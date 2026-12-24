// Small real files to attach: a PDF, a Word file, Hebrew text and a picture.
const { execFileSync } = require('node:child_process'), fs = require('node:fs');
const pdf_ = () => {
  const text = 'BT /F1 24 Tf 60 700 Td (The code is 4417) Tj ET', o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${text.length}>>stream\n${text}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let pdf = '%PDF-1.4\n'; const at = o.map((x, i) => { const n = pdf.length; pdf += `${i + 1} 0 obj${x}\nendobj\n`; return n; }), x = pdf.length; pdf += `xref\n0 6\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
};
module.exports = () => {
  const d = fs.mkdtempSync('/tmp/made-'); fs.mkdirSync(d + '/_rels'); fs.mkdirSync(d + '/word');
  fs.writeFileSync(d + '/[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  fs.writeFileSync(d + '/_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  fs.writeFileSync(d + '/word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Word says blue</w:t></w:r></w:p></w:body></w:document>');
  execFileSync('zip', ['-qr', 'a.docx', '.'], { cwd: d });
  return [{ name: 'report.pdf', data: pdf_() }, { name: 'letter.docx', data: fs.readFileSync(d + '/a.docx') }, { name: 'הערות.txt', data: Buffer.from('שלום מהקובץ') }, { name: 'gem.png', data: fs.readFileSync(__dirname + '/../ui/icon-192.png') }];
};
module.exports.pdf = pdf_;
/** Two scanned pages (fax compression, no text inside): "Scanned invoice 9921" and a second page. */
module.exports.scan = () => fs.readFileSync(__dirname + '/scan.pdf');
module.exports.long = () => Buffer.from(Array.from({ length: 9000 }, (_, i) => `Line ${i} of the log.`).join('\n') + '\nThe gate opens at 05:42.\n' + 'x '.repeat(500));
