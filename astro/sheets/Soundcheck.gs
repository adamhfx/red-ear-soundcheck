// Paste this file into a script bound to a dedicated Google Sheet. Run setupSoundcheck once.
// Leave the spreadsheet private. Only trusted administrators should be editors.
const RESULT_TAB = 'Soundcheck results';
const LOG_TAB = 'Soundcheck log';
const RESULT_HEADERS = ['Site','Experiment','Goal','A views','A conversions','A rate','B views','B conversions','B rate','B lift'];
const LOG_HEADERS = ['Site','Experiment','Variant','Goal','First shown (UTC)','Converted (UTC)','Row key'];

function setupSoundcheck() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (!book) throw Error('Open Apps Script from the destination spreadsheet.');
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperties();
  if (saved.book && saved.book !== book.getId()) throw Error('This project is already bound to another destination.');
  if (!saved.book && (book.getSheetByName(RESULT_TAB) || book.getSheetByName(LOG_TAB))) {
    throw Error('Please use an empty dedicated spreadsheet. Existing Soundcheck tabs were left alone.');
  }
  if (!saved.book) {
    const results = book.insertSheet(RESULT_TAB,0);
    const log = book.insertSheet(LOG_TAB,1);
    style_(results,RESULT_HEADERS,[245,205,100,100,125,95,100,125,95,100]);
    style_(log,LOG_HEADERS,[245,205,94,105,215,215,140]);
    results.getRange('F2:F').setNumberFormat('0.00%');
    results.getRange('I2:I').setNumberFormat('0.00%');
    results.getRange('J2:J').setNumberFormat('+0.00%;-0.00%;0.00%');
    log.getRange('E2:F').setNumberFormat('@');
    log.hideColumns(7);
    const secret = (Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,'').toLowerCase();
    props.setProperties({book: book.getId(), secret: secret,
      results: String(results.getSheetId()), log: String(log.getSheetId())});
    book.setActiveSheet(results);
  }
  SpreadsheetApp.getUi().alert('Store this private signing key in SOUNDCHECK_SHEETS_SECRET on the server. Never paste it into a public variable, a spreadsheet cell, or page markup.\n\n'+props.getProperty('secret'));
}

function style_(sheet,headers,widths) {
  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(2);
  sheet.setRowHeight(1,36);
  sheet.getRange(1,1,1,headers.length).setValues([headers]).setBackground('#133541')
    .setFontColor('#ffffff').setFontWeight('bold').setVerticalAlignment('middle');
  widths.forEach((width,index) => sheet.setColumnWidth(index+1,width));
  sheet.setTabColor(sheet.getName() === RESULT_TAB ? '#b32c20' : '#297568');
}

function reply_(ok) {
  return ContentService.createTextOutput(JSON.stringify({ok:ok})).setMimeType(ContentService.MimeType.JSON);
}

function authentic_(secret,body,signature) {
  if (!secret || typeof body !== 'string' || typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const bytes = Utilities.computeHmacSha256Signature(body,secret,Utilities.Charset.UTF_8);
  let diff = 0;
  for (let i=0;i<32;i++) diff |= (bytes[i] & 255) ^ parseInt(signature.slice(i*2,i*2+2),16);
  return diff === 0;
}

function doPost(e) {
  try {
    const raw = e.postData.contents;
    if (!raw || raw.length > 2100) return reply_(false);
    const cfg = PropertiesService.getScriptProperties().getProperties();
    const {payload,signature} = JSON.parse(raw);
    if (!authentic_(cfg.secret,payload,signature)) return reply_(false);
    const row = JSON.parse(payload);
    if (!Number.isSafeInteger(row.issued) || Math.abs(Date.now()-row.issued)>300000 ||
        !/^https?:\/\/[A-Za-z0-9.:-]+$/.test(row.site) || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(row.id) ||
        !['click','submit','custom'].includes(row.goal) || !['A','B'].includes(row.variant) ||
        !/^[a-f0-9]{64}$/.test(row.rowKey) || !Number.isSafeInteger(row.exposedAt) ||
        (row.convertedAt !== null && (!Number.isSafeInteger(row.convertedAt) || row.convertedAt<row.exposedAt))) return reply_(false);
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(6500)) return reply_(false);
    try {
      const book = SpreadsheetApp.openById(cfg.book);
      const log = book.getSheetByName(LOG_TAB), results = book.getSheetByName(RESULT_TAB);
      if (!log || !results || String(log.getSheetId()) !== cfg.log || String(results.getSheetId()) !== cfg.results ||
          !sameHeaders_(log,LOG_HEADERS) || !sameHeaders_(results,RESULT_HEADERS)) throw Error('Unexpected tab layout');
      store_(log,results,row);
      SpreadsheetApp.flush();
    } finally { lock.releaseLock(); }
    return reply_(true);
  } catch (_) { return reply_(false); }
}

function sameHeaders_(sheet,headers) {
  const cells = sheet.getRange(1,1,1,headers.length).getValues()[0];
  return headers.every((v,i)=>cells[i]===v);
}

function store_(log,results,row) {
  const key = 'sc_' + row.rowKey;
  const count = log.getLastRow()-1;
  const match = count > 0 && log.getRange(2,7,count,1).createTextFinder(key).matchEntireCell(true).findNext();
  const stamp = row.convertedAt === null ? '' : new Date(row.convertedAt).toISOString();
  const data = [row.site,row.id,row.variant,row.goal,new Date(row.exposedAt).toISOString(),stamp,key];
  if (match) {
    const n = match.getRow();
    const stored = log.getRange(n,1,1,7).getValues()[0];
    if (data.slice(0,5).some((v,i) => v !== stored[i])) throw Error('Conflicting assignment');
    if (stamp && !stored[5]) log.getRange(n,6).setValue(stamp);
  } else {
    log.appendRow(data);
  }
  // Rebuild the affected summary even after a duplicate. A retry repairs an interrupted write.
  const rows = log.getRange(2,1,log.getLastRow()-1,6).getValues();
  const summary = summarize_(rows,row.site,row.id,row.goal);
  const last = results.getLastRow();
  const index = last > 1 ? results.getRange(2,1,last-1,3).getValues()
    .findIndex(cells=>cells[0]===row.site && cells[1]===row.id && cells[2]===row.goal) : -1;
  if (index < 0) results.appendRow(summary);
  else results.getRange(index+2,1,1,summary.length).setValues([summary]);
}

function summarize_(rows,site,id,goal) {
  const views = {A:0,B:0}, conversions = {A:0,B:0};
  for (const [host,test,arm,kind,shown,converted] of rows) {
    if (site !== host || test !== id || goal !== kind || !shown || !['A','B'].includes(arm)) continue;
    views[arm]++;
    if (converted) conversions[arm]++;
  }
  const a = views.A ? conversions.A/views.A : '';
  const b = views.B ? conversions.B/views.B : '';
  return [site,id,goal,views.A,conversions.A,a,views.B,conversions.B,b,a > 0 && b !== '' ? b/a-1 : ''];
}
