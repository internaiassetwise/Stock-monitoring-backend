// settleCategory: the hard rules held over a category Gemini (or a backfill)
// chose. Headlines are real rows from news_feed, Sep–Nov 2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settleCategory } from '../news-taxonomy.mjs';

test('the stock named in the headline is COMPANY whatever was claimed', () => {
  assert.equal(settleCategory('TITLE', 'MACRO', 'TITLE โชว์กำไร 9 เดือนโต 111% แบ็กล็อกแน่น'), 'COMPANY');
  assert.equal(settleCategory('TITLE', 'INDUSTRY', 'ASW ส่ง TITLE ตั้ง 4 บริษัทย่อยใหม่ รุกธุรกิจโรงแรม-ออนเซ็น'), 'COMPANY');
  assert.equal(settleCategory('ASW', 'INDUSTRY', 'แอสเซทไวส์ JV บิ๊กอสังหาฯญี่ปุ่น ผุด “โวโค่ ภูเก็ต บางเทา”'), 'COMPANY');
});

test('COMPANY without the stock named anywhere falls back to the keyword rules', () => {
  assert.equal(settleCategory('ASW', 'COMPANY', 'หุ้น DELTA ร่วง หลังผลประกอบการ Q3/69 ต่ำกว่าคาด'), 'MACRO');
  // …but a summary that names ASW keeps it (brand-only headlines).
  assert.equal(settleCategory('ASW', 'COMPANY', 'เปิดตัวคอนโดใหม่ย่านรัชดา', 'แอสเซทไวส์เปิดตัวโครงการใหม่'), 'COMPANY');
});

test('ASW POLITICS that is about markets, trade or the economy → MACRO', () => {
  assert.equal(settleCategory('ASW', 'POLITICS', 'ตลท. บังคับใช้ 8 มาตรการซื้อขายใหม่ เริ่ม 16 พ.ย. ยกระดับเชื่อมั่นตลาดทุน'), 'MACRO');
  assert.equal(settleCategory('ASW', 'POLITICS', 'นายกฯ อนุทิน-ทรัมป์ ลงนามความตกลงการค้าต่างตอบแทน'), 'MACRO');
  assert.equal(settleCategory('ASW', 'POLITICS', 'IMF เตือนรัฐบาลไทยเรื่องหนี้ครัวเรือนและการกู้เงิน'), 'MACRO');
});

test('politics proper stays POLITICS, even when it names the economy', () => {
  assert.equal(settleCategory('ASW', 'POLITICS', 'ฝ่ายค้านยื่นญัตติอภิปรายไม่ไว้วางใจ 18 รัฐมนตรี'), 'POLITICS');
  assert.equal(settleCategory('ASW', 'POLITICS', 'ม็อบต้าน IMF-World Bank ชุมนุมใกล้ศูนย์ฯ สิริกิติ์'), 'POLITICS');
  assert.equal(settleCategory('ASW', 'POLITICS', 'สภาฯ เตรียมลงมติ พ.ร.บ. งบประมาณปี 2570 วงเงิน 3.78 ล้านล้านบาท'), 'POLITICS');
});

test('disasters are MACRO on both panels', () => {
  assert.equal(settleCategory('ASW', 'POLITICS', 'รัฐบาลเร่งแก้ปัญหาน้ำท่วมและภัยพิบัติทั่วประเทศ'), 'MACRO');
  assert.equal(settleCategory('TITLE', 'TOURISM', 'แผ่นดินไหว นักท่องเที่ยวยกเลิกทริปภูเก็ต'), 'MACRO');
  assert.equal(settleCategory('ASW', 'RATES', 'ครม. ไฟเขียวเยียวยาน้ำท่วม 69 พักชำระหนี้ 1 ปี ปล่อยสินเชื่อซ่อม'), 'MACRO');
});

test('…but a property, rival or policy story about a disaster keeps its bucket', () => {
  assert.equal(settleCategory('ASW', 'INDUSTRY', 'น้ำท่วมจุดเปลี่ยนอสังหาฯ ทำเลปลอดภัยแต้มต่อ'), 'INDUSTRY');
  assert.equal(settleCategory('ASW', 'COMPETITOR', 'CGSI ชี้อสังหาฯ พรีเซล Q3 ถูกน้ำท่วมกดดัน ชู AP-SIRI-SPALI'), 'COMPETITOR');
  assert.equal(settleCategory('ASW', 'GOV_POLICY', 'ครม. เคาะงบ 558 ล้าน เยียวยาน้ำท่วม'), 'GOV_POLICY');
});

test('a TITLE COMPANY pick is kept on the bare ticker, brand or parent', () => {
  assert.equal(settleCategory('TITLE', 'COMPANY', 'TITLE เตรียมโอนบิ๊กโปรเจกต์ในครึ่งปีหลัง'), 'COMPANY');
  assert.equal(settleCategory('TITLE', 'COMPANY', 'THE TITLE VIVANA KAMALA เปิดตัวอย่างเป็นทางการ'), 'COMPANY');
  assert.equal(settleCategory('TITLE', 'COMPANY', 'ASW มั่นใจครึ่งหลังดี ลุยโอนโครงการภูเก็ต'), 'COMPANY');
  assert.notEqual(settleCategory('TITLE', 'COMPANY', 'PHUKET TITLE DEED PROBE widens'), 'COMPANY');
});

test('TITLE FX has to be about a currency; gold is not FX', () => {
  assert.equal(settleCategory('TITLE', 'FX', 'ราคาทองวันนี้ (26 พ.ย. 69) ปิดตลาดทะยาน +450 บาท'), 'MACRO');
  assert.equal(settleCategory('TITLE', 'FX', 'Phuket Condos for Sale: A Practical Guide for Smart Buyers'), 'INDUSTRY');
  assert.equal(settleCategory('TITLE', 'FX', 'รูเบิลอ่อนค่าหนักสุดในรอบ 6 เดือน'), 'FX');
  assert.equal(settleCategory('TITLE', 'FX', 'ธปท. จับตา USD/THB ผันผวน'), 'FX');
  assert.equal(settleCategory('TITLE', 'FX', "บ.จีนพึ่ง 'ระบบเงินใต้ดิน' ค้าขายกับรัสเซีย"), 'FX');
});

test('an ordinary pick is left alone', () => {
  assert.equal(settleCategory('ASW', 'COMPETITOR', 'เปิดผลประกอบการอสังหาฯ Q3/69 \'แสนสิริ\' แชมป์กำไร'), 'COMPETITOR');
  assert.equal(settleCategory('ASW', 'RATES', 'กนง. ส่งสัญญาณพร้อมขึ้นดอกเบี้ย ไม่รอ GDP ถึงศักยภาพ'), 'RATES');
  assert.equal(settleCategory('TITLE', 'TOURISM', 'เปิดสถิติ 10 เดือน! ผู้โดยสารขาเข้าภูเก็ต 4.2 ล้านคน'), 'TOURISM');
});

test('a category outside the stock\'s set is reclassified, not kept', () => {
  assert.equal(settleCategory('TITLE', 'POLITICS', 'กกต. นัดแถลงมติคดี "ฮั้ว สว." 229 ราย วันนี้'), 'MACRO');
});

test('a filing from the company\'s own page stays COMPANY without the name in the headline', () => {
  const url = 'https://www.set.or.th/th/market/news-and-alert/newsdetails?id=105338301&symbol=ASW';
  assert.equal(settleCategory('ASW', 'COMPANY', 'งบการเงิน ไตรมาสที่ 1/2569 (สอบทานแล้ว)', '', url), 'COMPANY');
  assert.equal(settleCategory('ASW', 'COMPANY', 'มติที่ประชุมผู้ถือหุ้น', '', 'https://www.assetwise.co.th/investor-relations/news/set-news/x'), 'COMPANY');
  // another symbol's page is not ASW's
  assert.notEqual(settleCategory('ASW', 'COMPANY', 'เปิดตัวคอนโดใหม่ย่านบางนา', '', 'https://www.set.or.th/x?symbol=ASWX'), 'COMPANY');
});

test('ASW spelled "ASSET WISE", its brands, and bare filing titles keep COMPANY', () => {
  assert.equal(settleCategory('ASW', 'COMPANY', 'ASSET WISE ประกาศแผนปี 2566 ลุยเปิด 12 โครงการใหม่'), 'COMPANY');
  assert.equal(settleCategory('ASW', 'COMPANY', 'โครงการ Modiz Sukhumvit 50 และ Kave TU ก่อสร้างแล้วเสร็จพร้อมโอนกรรมสิทธิ์'), 'COMPANY');
  assert.equal(settleCategory('ASW', 'COMPANY', 'งบการเงินไตรมาสที่ 3/2564 (Financial Statements Q3/2021)'), 'COMPANY');
  assert.equal(settleCategory('TITLE', 'COMPANY', 'คำอธิบายและวิเคราะห์ของฝ่ายจัดการ ไตรมาสที่ 3 สิ้นสุดวันที่ 30 ก.ย. 2563'), 'COMPANY');
  // a brand alone never GRANTS company
  assert.equal(settleCategory('ASW', 'INDUSTRY', 'คอนโด Kave รอบมหาวิทยาลัย ขายดี'), 'INDUSTRY');
});

test('an oil story caused by a storm stays OIL', () => {
  assert.equal(settleCategory('TITLE', 'OIL', 'ราคาน้ำมันดิบปรับขึ้นจากพายุและคว่ำบาตรอิหร่าน'), 'OIL');
});
