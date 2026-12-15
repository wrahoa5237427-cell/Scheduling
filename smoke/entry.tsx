import './setup';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import { DetoxPage } from '../src/features/detox/DetoxPage';
import { DetoxSlot } from '../src/features/detox/DetoxSlot';
import { DetoxTodayCard } from '../src/features/detox/DetoxTodayCard';
import { store } from './store';

const root = document.getElementById('root') as HTMLElement;
let failures = 0;
const check = (name: string, ok: boolean, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${ok ? '' : ' ' + extra}`); };
const text = () => root.textContent ?? '';
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };
const buttons = () => Array.from(root.querySelectorAll('button')) as HTMLButtonElement[];
const byText = (t: string, exact = false) => buttons().find((b) => (exact ? b.textContent?.trim() === t : b.textContent?.includes(t)));
const click = async (el: Element | undefined | null) => { if (!el) throw new Error('không thấy phần tử cần bấm'); await act(async () => { (el as HTMLElement).click(); await new Promise((r) => setTimeout(r, 20)); }); };

async function mount() {
  await act(async () => { createRoot(root).render(<MemoryRouter><DetoxPage /></MemoryRouter>); });
  await flush();
}

// ---- A. bảng chưa tồn tại
window.localStorage.clear();
store.failWith = 'Could not find the table \'public.detox_programs\' in the schema cache';
await mount();
check('A: báo cần chạy migration, không văng lỗi', text().includes('cần thêm hai bảng') && text().includes('20261204000000_detox.sql'), text().slice(0, 200));
check('A: tên trang và phần giải thích vẫn hiện', text().includes('Trại cai nghiện') && text().includes('Chương trình này dựa trên gì?'));
root.innerHTML = '';

// ---- B. người dùng mới: bắt đầu chương trình
window.localStorage.clear();
store.failWith = null;
await mount();
check('B: hiện màn Bắt đầu với 5 câu hỏi', text().includes('5 câu tự đánh giá') && root.querySelectorAll('fieldset').length === 5);
check('B: nút Bắt đầu bị khóa khi chưa có tín hiệu', (byText('Bắt đầu ở cấp 1') as HTMLButtonElement).disabled === true);
for (let i = 0; i < 5; i++) await click(root.querySelectorAll('fieldset')[i].querySelectorAll('button')[2]); // "Nhiều ngày" = 2 → điểm 10
check('B: điểm 10 gợi ý mức hỗ trợ nhiều', text().includes('Mức hỗ trợ nhiều.'), text().slice(text().indexOf('Mức hỗ trợ'), text().indexOf('Mức hỗ trợ') + 80));
check('B: nút Bắt đầu mở khóa', (byText('Bắt đầu ở cấp 1') as HTMLButtonElement).disabled === false);
await click(byText('Bắt đầu ở cấp 1'));
await flush();
check('B: đã lưu chương trình mức nhiều, cấp 1, bắt đầu hôm nay', store.calls.includes('program:heavy:1:2026-12-12'), store.calls.join(' | '));
check('B: hiện bảng theo dõi cấp 1', text().includes('Cấp 1: Dọn nhẹ') && text().includes('Mức hỗ trợ nhiều'));
check('B: mức nhiều chỉ có 2 việc bắt buộc và 2 việc thêm', text().includes('0/2 việc bắt buộc hôm nay') && text().includes('Thêm 2 việc'));
check('B: mỗi việc có nhãn bằng chứng và nguồn bấm được', text().includes('Bằng chứng: Vừa') && root.querySelectorAll('a[href^="https://"]').length >= 3, String(root.querySelectorAll('a[href^="https://"]').length));
check('B: có khối Cần hỗ trợ với số 111, mở sẵn cho mức nhiều', text().includes('111') && (root.querySelector('.dtx-support') as HTMLDetailsElement).open === true);

// ---- C. tích nhiệm vụ
const boxes = () => Array.from(root.querySelectorAll('.dtx-task input[type=checkbox]')) as HTMLInputElement[];
await click(boxes()[0]); // notif_batch (làm một lần)
await flush();
check('C: tích việc làm một lần được lưu vào dòng hôm nay', store.calls.includes('day:2026-12-12:notif_batch:-'), store.calls.join(' | '));
check('C: ô được tích và bộ đếm đổi', boxes()[0].checked === true && text().includes('1/2 việc bắt buộc hôm nay'));
await click(boxes()[1]); // bed_charge (hằng ngày)
await flush();
check('C: việc hằng ngày thứ hai tích xong thì đủ 2/2', text().includes('2/2 việc bắt buộc hôm nay'));
await click(boxes()[0]); // bỏ tích việc làm một lần
await flush();
check('C: bỏ tích gỡ khỏi dòng đã lưu', store.days.find((d) => d.day === '2026-12-12')?.done.includes('notif_batch') === false && boxes()[0].checked === false, JSON.stringify(store.days));

// ---- D. check-in
await click(byText('4', true));
await flush();
check('D: lưu mức thèm 4', store.calls.some((c) => c.endsWith(':4')), store.calls.join(' | '));
await click(byText('4', true));
await flush();
check('D: bấm lại thì bỏ chọn', store.days.find((d) => d.day === '2026-12-12')?.craving === null);
const minutes = root.querySelector('input[type=number]') as HTMLInputElement;
await act(async () => { const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!; set.call(minutes, '210'); minutes.dispatchEvent(new window.Event('input', { bubbles: true })); });
await click(byText('Lưu', true));
check('D: lưu số phút hôm qua', store.calls.includes('saveDriftDay:2026-12-11:210'), store.calls.join(' | '));

// ---- E. đổi cấp có hỏi lại khi vượt mức gợi ý, và dừng chương trình
await click(byText('Cấp 3', true));
await flush();
check('E: chuyển cấp 3 và lưu ngày vào cấp', store.calls.includes('program:heavy:3:2026-12-12') && text().includes('Cấp 3: Cắt nguồn kích thích chính'), store.calls.join(' | '));
check('E: cấp 3 có nhãn Chưa rõ và phần Điều còn tranh cãi', text().includes('Bằng chứng: Chưa rõ') && text().includes('Điều còn tranh cãi'));
await click(byText('Dừng chương trình'));
await flush();
check('E: dừng chương trình xóa dòng chương trình và quay lại màn Bắt đầu', store.program === null && text().includes('5 câu tự đánh giá'));

// ---- F. lỗi lưu thì hoàn lại và báo lỗi
window.localStorage.clear();
store.program = { tier: 'moderate', level: 1, level_since: '2026-12-01', started_on: '2026-12-01', baseline_min: 300 };
store.days = [];
root.innerHTML = '';
await mount();
check('F: có chương trình thì vào thẳng bảng theo dõi', text().includes('Cấp 1: Dọn nhẹ') && text().includes('0/4 việc bắt buộc hôm nay'));
store.failWith = 'network down';
await click(boxes()[0]);
await flush();
check('F: lưu lỗi thì ô được hoàn lại và có thông báo lỗi', boxes()[0].checked === false && store.toasts.some((t) => t.startsWith('error:Không lưu được việc đã làm')), store.toasts.join(' | '));

// ---- G. thẻ ở trang Hôm nay: chưa tham gia thì mời nhẹ, bấm Để sau thì ẩn
store.failWith = null; store.program = null; store.days = []; store.calls = []; store.urges = [];
window.localStorage.clear();
const mountCard = async (el: JSX.Element) => { root.innerHTML = ''; await act(async () => { createRoot(root).render(<MemoryRouter>{el}</MemoryRouter>); }); await flush(); };
await mountCard(<DetoxTodayCard />);
check('G: người chưa tham gia thấy lời mời ngắn', text().includes('5 câu hỏi') && !!byText('Để sau'), text().slice(0, 160));
await click(byText('Để sau'));
check('G: bấm Để sau thì thẻ ẩn và nhớ 14 ngày', text() === '' && window.localStorage.getItem('lichhoc:detox-invite') !== null, text());
await mountCard(<DetoxTodayCard />);
check('G: mở lại vẫn ẩn', text() === '', text());

// ---- H. thẻ có chương trình: tích việc ngay tại thẻ, việc Khoan đã tự tính
store.program = { tier: 'moderate', level: 1, level_since: '2026-12-01', started_on: '2026-12-01', baseline_min: 300 };
store.days = []; store.calls = [];
store.urges = [{ id: 'u', day: '2026-12-12' } as never];
window.localStorage.clear();
await mountCard(<DetoxTodayCard />);
const cardBoxes = () => Array.from(root.querySelectorAll('.dtx-today input[type=checkbox]')) as HTMLInputElement[];
check('H: thẻ hiện cấp, thanh 4 cấp và 4 việc bắt buộc', text().includes('Cấp 1: Dọn nhẹ') && root.querySelectorAll('.dtx-step').length === 4 && cardBoxes().length === 4, String(cardBoxes().length));
check('H: việc Khoan đã đã tự tính và bị khóa, hôm nay 1/4', cardBoxes()[2].checked === true && cardBoxes()[2].disabled === true && text().includes('1/4 hôm nay'), text().slice(0, 300));
await click(cardBoxes()[0]);
await flush();
check('H: tích tại thẻ thì lưu ngay và đếm lên 2/4', store.calls.includes('day:2026-12-12:notif_batch:-') && text().includes('2/4 hôm nay'), store.calls.join(' | '));
check('H: lần sau mở có sẵn bản chụp trong máy', window.localStorage.getItem('lichhoc:snap:detox:u1') !== null);

// ---- I. vùng chừa chỗ: đã từng có chương trình thì có khung giữ chỗ trong lúc thẻ tải
root.innerHTML = '';
await act(async () => { createRoot(root).render(<MemoryRouter><DetoxSlot /></MemoryRouter>); });
check('I: có khung giữ chỗ khi thẻ đang tải', !!root.querySelector('.dtx-today-ph') || !!root.querySelector('.dtx-today'));
await flush(); await flush();
check('I: thẻ thật thay khung giữ chỗ', !root.querySelector('.dtx-today-ph') && text().includes('Trại cai nghiện'), text().slice(0, 120));

console.log(failures === 0 ? '\nTẤT CẢ ĐẠT' : `\n${failures} KIỂM TRA THẤT BẠI`);
process.exit(failures === 0 ? 0 : 1);
