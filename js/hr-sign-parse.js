// ==========================================
// ✍️ 직원명단.xlsx 「3싸인」 시트에서 사람별 사인 이미지 꺼내기 (hr-sign-parse.js)
// - SheetJS 에 들어 있는 XLSX.CFB 로 xlsx(zip)를 열어 그림(drawing)의 위치를 읽고, 그림 가운데가 걸친 줄의 사람에게 붙임
// - 한 줄에 그림이 여러 개면 맨 위에 덮인 것(나중에 넣은 것)을 씀
// - 엑셀에서 '자르기'한 그림은 자른 범위(crop), 돌린 그림은 각도(rot, 90° 단위)도 같이 넘김 → 화면에서 canvas 로 잘라·돌려 PNG 로 만듦
// - 이름은 B열(성명) · 직급 C열 · 부서 D열, 4번째 줄부터 (머리글 '성명'은 건너뜀)
// ==========================================

function parseHrSignWorkbook(u8, XLSXlib, sheetName = '3싸인') {
    const X = XLSXlib || XLSX;
    const zip = X.CFB.read(u8, { type: 'array' });
    const file = (path) => { const f = X.CFB.find(zip, '/' + path.replace(/^\/+/, '')); return f ? f.content : null; };
    const text = (path) => { const c = file(path); return c ? new TextDecoder('utf-8').decode(c instanceof Uint8Array ? c : new Uint8Array(c)) : null; };
    const relsOf = (path) => {   // 'xl/worksheets/sheet6.xml' → { rId: 'xl/drawings/drawing1.xml' }
        const dir = path.replace(/[^/]*$/, ''), out = {};
        const xml = text(`${dir}_rels/${path.split('/').pop()}.rels`) || '';
        xml.replace(/<Relationship\b[^>]*>/g, (tag) => {
            const id = (tag.match(/\bId="([^"]+)"/) || [])[1], target = (tag.match(/\bTarget="([^"]+)"/) || [])[1];
            if (!id || !target) return;
            const parts = (target.startsWith('/') ? target.slice(1) : dir + target).split('/'), norm = [];
            parts.forEach(s => { if (s === '..') norm.pop(); else if (s && s !== '.') norm.push(s); });
            out[id] = norm.join('/');
        });
        return out;
    };
    const unesc = (s) => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

    // 시트 이름 → 시트 파일
    const wbXml = text('xl/workbook.xml') || '';
    const tag = (wbXml.match(/<sheet\b[^>]*>/g) || []).find(t => unesc((t.match(/\bname="([^"]*)"/) || [])[1]) === sheetName);
    if (!tag) return null;
    const sheetPath = relsOf('xl/workbook.xml')[(tag.match(/\br:id="([^"]+)"/) || [])[1]];
    const sheetXml = text(sheetPath) || '';

    // 칸 값 (공유 문자열 포함)
    const ss = [];
    (text('xl/sharedStrings.xml') || '').replace(/<si>([\s\S]*?)<\/si>/g, (m, s) => { ss.push(unesc(s.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').replace(/<[^>]+>/g, ''))); });
    const cells = {}, heights = {};
    const defH = Number((sheetXml.match(/<sheetFormatPr\b[^>]*defaultRowHeight="([\d.]+)"/) || [])[1]) || 15;
    sheetXml.replace(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g, (m, attr, body, attr2) => {
        const a = attr || attr2 || '', r = Number((a.match(/\br="(\d+)"/) || [])[1]);
        const ht = (a.match(/\bht="([\d.]+)"/) || [])[1];
        if (r && ht) heights[r] = Number(ht);
        (body || '').replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, (m2, ca, inner) => {
            const ref = (ca.match(/\br="([A-Z]+)(\d+)"/) || []);
            if (!ref[1] || !inner) return;
            const isStr = /\bt="s"/.test(ca), isInline = /\bt="inlineStr"/.test(ca);
            const v = isInline ? (inner.match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1] : (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
            if (v === undefined) return;
            cells[ref[1] + ref[2]] = String(isStr ? ss[Number(v)] : unesc(v)).trim();
        });
    });
    const rowH = (r) => heights[r] ?? defH;   // r: 1부터 (엑셀 줄 번호)
    const yOf = (row0, offEmu) => { let y = 0; for (let r = 1; r <= row0; r++) y += rowH(r); return y + offEmu / 12700; };   // row0: 0부터

    // 그림 위치
    const sheetRels = relsOf(sheetPath);
    const drawingId = (sheetXml.match(/<drawing\b[^>]*r:id="([^"]+)"/) || [])[1];
    const pics = [];
    if (drawingId && sheetRels[drawingId]) {
        const dPath = sheetRels[drawingId], dXml = text(dPath) || '', dRels = relsOf(dPath);
        dXml.split(/<xdr:(?=twoCellAnchor|oneCellAnchor)/).slice(1).forEach((a, order) => {
            const embed = (a.match(/<a:blip\b[^>]*r:embed="([^"]+)"/) || [])[1];
            if (!embed || !dRels[embed]) return;
            const from = a.match(/<xdr:from>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>\s*<xdr:rowOff>(-?\d+)<\/xdr:rowOff>/);
            const to = a.match(/<xdr:to>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>\s*<xdr:rowOff>(-?\d+)<\/xdr:rowOff>/);
            const ext = a.match(/<xdr:ext\b[^>]*cy="(\d+)"/);
            if (!from) return;
            const y1 = yOf(Number(from[1]), Number(from[2]));
            const y2 = to ? yOf(Number(to[1]), Number(to[2])) : y1 + (ext ? Number(ext[1]) / 12700 : rowH(Number(from[1]) + 1));
            const rect = (a.match(/<a:srcRect\b[^>]*>/) || [''])[0];
            const pct = (k) => Number((rect.match(new RegExp(`\\b${k}="(-?\\d+)"`)) || [])[1] || 0) / 100000;
            const rot = ((Math.round(Number((a.match(/<a:xfrm [^>]*rot="(-?[0-9]+)"/) || [])[1] || 0) / 60000 / 90) * 90) % 360 + 360) % 360;
            const path = dRels[embed];
            pics.push({ order, mid: (y1 + y2) / 2, path, ext: path.split('.').pop().toLowerCase(), crop: { l: pct('l'), t: pct('t'), r: pct('r'), b: pct('b') }, rot });
        });
    }

    // 사람 줄 (4번째 줄부터 B열 이름)
    const people = [];
    const lastRow = Math.max(0, ...Object.keys(cells).map(k => Number(k.replace(/^[A-Z]+/, ''))));
    let top = yOf(3, 0);
    for (let r = 4; r <= lastRow; r++) {
        const y1 = top, y2 = top + rowH(r);
        top = y2;
        const name = cells['B' + r];
        if (!name || name === '성명') continue;
        const mine = pics.filter(p => p.mid >= y1 && p.mid < y2).sort((a, b) => b.order - a.order);
        const pic = mine[0];
        people.push({ row: r, name, position: cells['C' + r] || '', department: cells['D' + r] || '', pics: mine.length,
            img: pic ? { bytes: file(pic.path), ext: pic.ext, crop: pic.crop, rot: pic.rot } : null });
    }
    return people;
}

if (typeof module !== 'undefined') module.exports = { parseHrSignWorkbook };
