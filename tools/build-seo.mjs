// Writes plain HTML pages that search engines can index without running the app:
//   subjects/index.html          every subject and field, with links
//   subjects/<id>/index.html     one page per subject: description, prerequisites, what it leads to, free resources
//   sitemap.xml, robots.txt
// The data is read from index.html itself, so edit the data there and re-run:
//   node tools/build-seo.mjs
// CI (.github/workflows/seo-check.yml) fails if the generated files are out of date.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const SITE = 'https://sidlad.github.io/course18-atlas/';
const root = new URL('../', import.meta.url);
const html = readFileSync(new URL('index.html', root), 'utf8');

// The data block runs from the first `const LA=` to just before `const G1=`. It is plain data plus two arrow helpers.
const start = html.indexOf('const LA=');
const end = html.indexOf('const G1=');
if (start < 0 || end < 0) throw new Error('Could not find the data block in index.html');
const data = runInNewContext(`${html.slice(start, end)}\n({N,M,RES,FIELDS,resUrl});`);
const { N, M, RES, FIELDS, resUrl } = data;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const subj = (id, prefix) => (M[id] ? `<a href="${prefix}${encodeURIComponent(id)}/">${esc(id)}</a> ${esc(M[id].t)}` : esc(id));

// Reverse edges: what each subject leads to.
const leadsTo = Object.fromEntries(N.map((n) => [n.id, []]));
for (const n of N) for (const g of n.catalogP || n.p || []) for (const id of g) if (leadsTo[id] && !leadsTo[id].includes(n.id)) leadsTo[id].push(n.id);

// Which fields list each subject.
const inFields = Object.fromEntries(N.map((n) => [n.id, []]));
for (const [k, f] of Object.entries(FIELDS)) {
  const ids = new Set([...(f.els || []), ...(f.st || []).flat(), ...Object.values(f.core || {})]);
  for (const id of ids) if (inFields[id]) inFields[id].push(f.name);
}

const STYLE = `:root{--bg:#f6f8fa;--paper:#fff;--fg:#1a2230;--muted:#5b6677;--line:#cfd7e1;--a:#2148c9}
@media (prefers-color-scheme:dark){:root{--bg:#11151c;--paper:#171c24;--fg:#e3e8ef;--muted:#9aa5b5;--line:#344151;--a:#82a7ff;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 "IBM Plex Sans",system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:860px;margin:0 auto;padding:24px 16px 56px}a{color:var(--a)}h1{font-family:"STIX Two Text",Georgia,serif;font-weight:600;font-size:clamp(28px,5vw,38px);line-height:1.15;margin:12px 0}
.top{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:14px}.card{background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:4px 18px;margin:16px 0}
.muted{color:var(--muted)}.btn{display:inline-block;margin:8px 0;padding:10px 16px;border-radius:8px;background:var(--a);color:#fff;text-decoration:none;font-weight:600}
@media (prefers-color-scheme:dark){.btn{color:#11151c}}ul{padding-left:22px}li{margin:3px 0}footer{margin-top:40px;font-size:13px;color:var(--muted)}`;

const FOOT = `<footer>Prerequisites come from the MIT Catalog; field lists come from the MIT Math Department roadmaps. <strong>Unofficial. Not affiliated with or endorsed by MIT.</strong> Confirm a real plan with the Math Undergraduate Office.</footer>`;

function page({ path, title, description, body, ld, up }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Course 18 Atlas">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${path}">
<style>${STYLE}</style>
${ld ? `<script type="application/ld+json">${JSON.stringify(ld)}</script>` : ''}
</head>
<body>
<div class="wrap">
<nav class="top" aria-label="Site"><a href="${up}">Course 18 Atlas (interactive map)</a><a href="${up}subjects/">All subjects</a></nav>
<main>
${body}
</main>
${FOOT}
</div>
</body>
</html>
`;
}

const plainDesc = (n) => n.d.replace(/\s+/g, ' ').trim();

function prereqHtml(n, prefix) {
  if (n.catalog) return `<p>${esc(n.catalog.rule)}</p>`;
  if (n.two) return '<p>Any two math subjects numbered 18.100 or above.</p>';
  const groups = n.p || [];
  if (!groups.length) return '<p>None.</p>';
  return `<ul>${groups.map((g) => `<li>${g.map((id) => subj(id, prefix)).join(' <em>or</em> ')}</li>`).join('')}</ul>`;
}

function subjectPage(n) {
  const prefix = '../';
  const res = RES[n.id] || [];
  const resHtml = res.length
    ? `<ul>${res
        .map((r) =>
          r[0] === 'b'
            ? `<li>Textbook: ${esc(r[1])}</li>`
            : `<li><a href="${esc(resUrl(r))}" rel="noopener">${esc(r[2])}</a> <span class="muted">(${r[0] === 'o' ? 'MIT OpenCourseWare' : 'web'}${r[3] ? ', ' + esc(r[3]) : ''})</span></li>`,
        )
        .join('')}</ul>`
    : `<p><a href="https://ocw.mit.edu/search/?q=${encodeURIComponent(n.id)}">Search MIT OpenCourseWare</a></p>`;
  const along = !n.catalog && (n.c || []).length
    ? `<h2>Can be taken in the same term</h2><ul>${n.c.map((g) => `<li>${g.map((id) => subj(id, prefix)).join(' <em>or</em> ')}</li>`).join('')}</ul>`
    : '';
  const next = leadsTo[n.id].length ? `<h2>What it leads to</h2><ul>${leadsTo[n.id].map((id) => `<li>${subj(id, prefix)}</li>`).join('')}</ul>` : '';
  const fields = inFields[n.id].length ? `<h2>Fields that use it</h2><p>${inFields[n.id].map(esc).join(', ')}</p>` : '';
  const body = `<h1>${esc(n.number||n.id)} ${esc(n.t)}</h1>
${n.d?`<p>${esc(plainDesc(n))}</p>`:''}
${n.catalog?`<p>${[n.catalog.level,n.catalog.offering,n.catalog.units,...n.catalog.aliases].filter(Boolean).map(esc).join(' · ')} · <a href="https://student.mit.edu/catalog/${n.catalog.registrar}.html#${n.number.replace(/J$/,'')}">MIT Registrar</a></p>`:''}
<a class="btn" href="../../#${encodeURIComponent(n.id)}">See ${esc(n.id)} on the interactive map</a>
<h2>Prerequisites</h2>
${prereqHtml(n, prefix)}
${along}
${next}
${fields}
<h2>Study it for free</h2>
${resHtml}`;
  return page({
    path: `subjects/${encodeURIComponent(n.id)}/`,
    up: '../../',
    title: `MIT ${n.id} ${n.t}: prerequisites and free resources | Course 18 Atlas`,
    description: `${n.id} ${n.t}. ${plainDesc(n)}`.slice(0, 300),
    body,
    ld: {
      '@context': 'https://schema.org',
      '@type': 'Course',
      courseCode: n.id,
      name: n.t,
      description: plainDesc(n),
      provider: { '@type': 'CollegeOrUniversity', name: 'Massachusetts Institute of Technology', sameAs: 'https://www.mit.edu/' },
      url: `${SITE}subjects/${encodeURIComponent(n.id)}/`,
    },
  });
}

function indexPage() {
  const math = N.filter((n) => n.id.startsWith('18.'));
  const other = N.filter((n) => !n.id.startsWith('18.'));
  const li = (n) => `<li><a href="${encodeURIComponent(n.id)}/">${esc(n.id)}</a> ${esc(n.t)}</li>`;
  const body = `<h1>MIT math (Course 18) subjects and prerequisites</h1>
<p>Every subject on the Course 18 Atlas, with its prerequisites, what it leads to and free MIT OpenCourseWare materials. The <a href="../">interactive map</a> plans a whole degree by field and shows the road to any subject term by term.</p>
<h2>Fields</h2>
<ul>${Object.values(FIELDS).map((f) => `<li><strong>${esc(f.name)}</strong>: ${esc(f.b)}</li>`).join('')}</ul>
<h2>Math subjects</h2>
<ul>${math.map(li).join('')}</ul>
<h2>Subjects outside math that math subjects require</h2>
<ul>${other.map(li).join('')}</ul>`;
  return page({
    path: 'subjects/',
    up: '../',
    title: 'MIT Course 18 math subjects: prerequisites and free resources | Course 18 Atlas',
    description: 'Every MIT math (Course 18) subject with its prerequisites, what it leads to, the fields that use it and free OpenCourseWare materials. Unofficial.',
    body,
  });
}

// Write everything fresh, so a removed subject also loses its page.
const out = new URL('subjects/', root);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(new URL('index.html', out), indexPage());
for (const n of N) {
  const dir = new URL(`${encodeURIComponent(n.id)}/`, out);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('index.html', dir), subjectPage(n));
}

// No <lastmod>: the pages are regenerated often and a date that changes without content changes is noise.
const urls = ['', 'subjects/', ...N.map((n) => `subjects/${encodeURIComponent(n.id)}/`)];
writeFileSync(
  new URL('sitemap.xml', root),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`,
);
writeFileSync(new URL('robots.txt', root), `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
console.log(`Wrote ${N.length} subject pages, subjects/index.html, sitemap.xml and robots.txt`);
