import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { IconDownload, IconLogout } from '../../components/icons';
import { Dialog } from '../../components/Dialog';
import { Segmented } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import { fmtMin, parseHHMM } from '../../engine/time';
import { DAY_PART_OPTIONS } from '../../lib/areas';
import { toISODate } from '../../lib/dates';
import { getThemePref, setThemePref, type ThemePref } from '../../lib/theme';
import type { DayPart, Prefs } from '../../types';
import { useAuth } from '../auth/AuthProvider';

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'Theo thiết bị' },
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
];

/** Ô CSV bắt đầu bằng = + - @ có thể bị Excel hiểu là công thức: thêm dấu nháy để vô hiệu hóa. */
function csvCell(v: string | number | null): string {
  let s = v === null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function SettingsPage() {
  const { prefs, savePrefs, entries, allAreas, deleteAccount } = useData();
  const { signOut, session } = useAuth();
  const [delOpen, setDelOpen] = useState(false);
  const [delText, setDelText] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  const toast = useToast();
  const [theme, setTheme] = useState<ThemePref>(getThemePref);
  const [draft, setDraft] = useState<Prefs>(prefs);
  const [wake, setWake] = useState(fmtMin(prefs.wake_min));
  const [sleep, setSleep] = useState(fmtMin(prefs.sleep_min));
  const [bed, setBed] = useState(fmtMin(prefs.bed_min));
  const [lunch, setLunch] = useState(fmtMin(prefs.lunch_start_min));
  const [dinner, setDinner] = useState(fmtMin(prefs.dinner_start_min));
  const [altsText, setAltsText] = useState(prefs.alternatives.join('\n'));
  const [busy, setBusy] = useState(false);
  const areaName = useMemo(() => new Map(allAreas.map((a) => [a.id, a.name])), [allAreas]);

  const set = <K extends keyof Prefs>(key: K, value: Prefs[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const num = (v: string): number => (v === '' ? 0 : Number(v.replace(/[^\d]/g, '')));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const w = parseHHMM(wake);
    const s = parseHHMM(sleep);
    const b = parseHHMM(bed);
    const l = parseHHMM(lunch);
    const dn = parseHHMM(dinner);
    const alternatives = altsText.split('\n').map((x) => x.trim()).filter((x) => x !== '').slice(0, 5);
    // Chuỗi và danh sách đã làm do các trang khác cập nhật; không ghi đè bằng bản nháp cũ của trang này.
    const { streak_since: _s, streak_best_sec: _b, streak_total_sec: _t, env_done: _e, ...fields } = draft;
    const ok = await savePrefs({ ...fields, wake_min: w ?? draft.wake_min, sleep_min: s ?? draft.sleep_min, bed_min: b ?? draft.bed_min, lunch_start_min: l ?? draft.lunch_start_min, dinner_start_min: dn ?? draft.dinner_start_min, alternatives });
    setBusy(false);
    if (ok) toast.info('Đã lưu thiết lập.');
  }

  async function removeAccount() {
    if (delBusy) return;
    setDelBusy(true);
    const ok = await deleteAccount();
    setDelBusy(false);
    if (!ok) return;
    try {
      Object.keys(localStorage).filter((k) => k.startsWith('lichhoc:')).forEach((k) => localStorage.removeItem(k));
    } catch {
      /* localStorage bị chặn: bỏ qua */
    }
    await signOut();
  }

  function exportCsv() {
    const header = ['Bắt đầu', 'Kết thúc', 'Lĩnh vực', 'Số phút', 'Kết quả', 'Số lần lạc', 'Số lần rời tab', 'Số giây rời tab', 'Điện thoại', 'Không làm phiền', 'Bước đầu tiên đã ghi'];
    const phone = { other_room: 'Phòng khác', bag: 'Trong cặp', desk: 'Úp trên bàn', near: 'Cạnh tay' } as const;
    const outcome = { done: 'Xong', partial: 'Một phần', wandering: 'Lan man' } as const;
    const lines = [header.map(csvCell).join(',')];
    for (const e of entries) {
      lines.push(
        [
          e.started_at, e.ended_at, areaName.get(e.area_id) ?? '', Math.round(e.duration_seconds / 60),
          e.outcome ? outcome[e.outcome] : '', e.distractions, e.tab_leaves, e.away_seconds ?? 0,
          e.phone_state ? phone[e.phone_state] : '', e.phone_state ? (e.phone_dnd ? 'Có' : 'Không') : '', e.next_step,
        ].map(csvCell).join(','),
      );
    }
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lich-hoc-${toISODate(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="page page-narrow">
      <header className="page-head">
        <div>
          <h1>Cài đặt</h1>
          <p className="page-sub">Những con số này quyết định cách web tính sức chứa mỗi ngày của bạn.</p>
        </div>
      </header>

      <form className="stack" onSubmit={onSubmit}>
        <section className="settings-group" aria-label="Giao diện">
          <h2>Giao diện</h2>
          <Segmented
            label="Giao diện"
            options={THEMES}
            value={theme}
            onChange={(v) => {
              if (!v) return;
              setTheme(v);
              setThemePref(v);
            }}
          />
        </section>

        <section className="settings-group" aria-label="Ngày của bạn">
          <h2>Ngày của bạn</h2>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="s-wake">Bắt đầu ngày lúc</label>
              <input id="s-wake" type="time" step={300} className="input" value={wake} onChange={(e) => setWake(e.target.value)} />
            </div>
            <div className="field">
              <label className="label" htmlFor="s-sleep">Học muộn nhất đến</label>
              <input id="s-sleep" type="time" step={300} className="input" value={sleep} onChange={(e) => setSleep(e.target.value)} />
            </div>
            <div className="field">
              <label className="label" htmlFor="s-trans">Chuẩn bị và đi lại (phút)</label>
              <input id="s-trans" className="input" inputMode="numeric" value={draft.transition_min} onChange={(e) => set('transition_min', num(e.target.value))} />
              <span className="hint">Thời gian chừa trước giờ đi học hoặc đi lớp.</span>
            </div>
          </div>
          <div className="field">
            <label className="label" htmlFor="s-best">Bạn tỉnh táo nhất vào lúc nào?</label>
            <select id="s-best" className="select" value={draft.best_part} onChange={(e) => set('best_part', e.target.value as DayPart)}>
              <option value="any">Chưa rõ</option>
              {DAY_PART_OPTIONS.filter((p) => p.key !== 'any').map((p) => (
                <option key={p.key} value={p.key}>{p.label}</option>
              ))}
            </select>
            <span className="hint">Lĩnh vực ưu tiên cao sẽ được xếp vào buổi này trước. Không chắc thì để Chưa rõ, mỗi người một khác.</span>
          </div>
        </section>

        <section className="settings-group" aria-label="Giờ sinh hoạt">
          <h2>Giờ sinh hoạt</h2>
          <p className="hint">Những giờ này không bao giờ bị xếp học và hiện trong lịch trình trong ngày. Điền 0 nếu bạn không cần chừa.</p>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="s-morning">Dậy và vệ sinh (phút)</label>
              <input id="s-morning" className="input" inputMode="numeric" value={draft.morning_min} onChange={(e) => set('morning_min', num(e.target.value))} />
              <span className="hint">Tính từ giờ bắt đầu ngày.</span>
            </div>
            <div className="field">
              <label className="label" htmlFor="s-after">Về nhà, nghỉ sau buổi học cuối (phút)</label>
              <input id="s-after" className="input" inputMode="numeric" value={draft.after_min} onChange={(e) => set('after_min', num(e.target.value))} />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="s-lunch">Ăn trưa lúc</label>
              <input id="s-lunch" type="time" step={300} className="input" value={lunch} onChange={(e) => setLunch(e.target.value)} />
              <span className="hint">Nếu giữa hai buổi học chỉ cách nhau chút ít, web tự hiểu đó là giờ ăn trưa.</span>
            </div>
            <div className="field">
              <label className="label" htmlFor="s-lunch-len">Ăn trưa kéo dài (phút)</label>
              <input id="s-lunch-len" className="input" inputMode="numeric" value={draft.lunch_len_min} onChange={(e) => set('lunch_len_min', num(e.target.value))} />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="s-dinner">Ăn tối lúc</label>
              <input id="s-dinner" type="time" step={300} className="input" value={dinner} onChange={(e) => setDinner(e.target.value)} />
            </div>
            <div className="field">
              <label className="label" htmlFor="s-dinner-len">Ăn tối kéo dài (phút)</label>
              <input id="s-dinner-len" className="input" inputMode="numeric" value={draft.dinner_len_min} onChange={(e) => set('dinner_len_min', num(e.target.value))} />
            </div>
          </div>
          <label className="row" style={{ padding: 0 }}>
            <input type="checkbox" className="check" checked={draft.auto_plan} onChange={(e) => set('auto_plan', e.target.checked)} />
            <span>
              Tự xếp lịch mỗi ngày
              <span className="hint" style={{ display: 'block' }}>Mỗi ngày mở web lần đầu mà chưa còn khối nào chờ, web tự xếp phần còn lại của tuần. Khối bạn tự thêm hoặc đã khóa được giữ nguyên.</span>
            </span>
          </label>
        </section>

        <section className="settings-group" aria-label="Cách xếp lịch">
          <h2>Cách xếp lịch</h2>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="s-buffer">Phần dự phòng (%)</label>
              <input id="s-buffer" className="input" inputMode="numeric" value={draft.buffer_pct} onChange={(e) => set('buffer_pct', num(e.target.value))} />
              <span className="hint">Thời gian cố ý để trống. Kế hoạch kín 100% rất dễ vỡ.</span>
            </div>
            <div className="field">
              <label className="label" htmlFor="s-cap">Tối đa mỗi ngày (phút)</label>
              <input id="s-cap" className="input" inputMode="numeric" value={draft.day_cap_min} onChange={(e) => set('day_cap_min', num(e.target.value))} />
            </div>
            <div className="field">
              <label className="label" htmlFor="s-days">Số ngày học mỗi tuần</label>
              <input id="s-days" className="input" inputMode="numeric" value={draft.study_days_target} onChange={(e) => set('study_days_target', num(e.target.value))} />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="s-focus">Độ dài khối học mong muốn (phút)</label>
              <input id="s-focus" className="input" inputMode="numeric" value={draft.focus_min} onChange={(e) => set('focus_min', num(e.target.value))} />
            </div>
            <div className="field">
              <label className="label" htmlFor="s-min">Khối ngắn nhất (phút)</label>
              <input id="s-min" className="input" inputMode="numeric" value={draft.min_block} onChange={(e) => set('min_block', num(e.target.value))} />
            </div>
            <div className="field">
              <label className="label" htmlFor="s-max">Khối dài nhất (phút)</label>
              <input id="s-max" className="input" inputMode="numeric" value={draft.max_block} onChange={(e) => set('max_block', num(e.target.value))} />
            </div>
          </div>
          <p className="hint">Chưa có độ dài khối học nào tốt nhất cho mọi người. Hãy thử vài mức và xem trang Tiến độ để biết mức nào hợp với bạn.</p>
        </section>

        <section className="settings-group" aria-label="Khởi động và theo dõi">
          <h2>Khởi động và theo dõi</h2>
          <div className="field">
            <label className="label" htmlFor="s-cue">Tín hiệu bắt đầu của bạn</label>
            <textarea
              id="s-cue"
              className="textarea"
              value={draft.start_cue}
              maxLength={160}
              placeholder="Khi uống xong cốc nước buổi sáng, mình ngồi vào bàn và mở bài đầu tiên."
              onChange={(e) => set('start_cue', e.target.value)}
            />
            <span className="hint">Một câu dạng &quot;Khi … thì …&quot; gắn việc bắt đầu học với một việc bạn chắc chắn làm. Web sẽ nhắc lại câu này khi bạn chuẩn bị học.</span>
          </div>
          <label className="row" style={{ padding: 0 }}>
            <input type="checkbox" className="check" checked={draft.track_tab_leaves} onChange={(e) => set('track_tab_leaves', e.target.checked)} />
            <span>
              Đếm số lần rời tab khi đang học
              <span className="hint" style={{ display: 'block' }}>Chỉ để bạn tự nhìn lại. Web không chặn và không báo cho ai.</span>
            </span>
          </label>
        </section>

        <section className="settings-group" aria-label="Chống lướt vô thức">
          <h2>Chống lướt vô thức</h2>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="s-cap">Quỹ lướt mỗi ngày (phút)</label>
              <input id="s-cap" className="input" inputMode="numeric" value={draft.leisure_cap_min} onChange={(e) => set('leisure_cap_min', num(e.target.value))} />
              <span className="hint">Điền 0 để tắt. Chỉ nhắc nhẹ, không khóa gì. Nên bắt đầu bằng mức bạn thật sự đạt được rồi giảm dần.</span>
            </div>
            <div className="field">
              <label className="label" htmlFor="s-wait">Chờ ở Khoan đã (giây)</label>
              <input id="s-wait" className="input" inputMode="numeric" value={draft.gate_wait_sec} onChange={(e) => set('gate_wait_sec', num(e.target.value))} />
              <span className="hint">Từ 3 đến 30 giây.</span>
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="s-bed">Giờ đi ngủ mong muốn</label>
              <input id="s-bed" type="time" step={300} className="input" value={bed} onChange={(e) => setBed(e.target.value)} />
            </div>
            <div className="field">
              <label className="label" htmlFor="s-wind">Hạ nhịp trước giờ ngủ (phút)</label>
              <input id="s-wind" className="input" inputMode="numeric" value={draft.wind_down_min} onChange={(e) => set('wind_down_min', num(e.target.value))} />
              <span className="hint">Điền 0 để tắt nhắc hạ nhịp.</span>
            </div>
          </div>
          <div className="field">
            <label className="label" htmlFor="s-plan">Kế hoạch "Khi … thì …" lúc muốn lướt</label>
            <textarea
              id="s-plan"
              className="textarea"
              value={draft.urge_plan}
              maxLength={160}
              placeholder="Khi mình muốn mở TikTok vì chán, mình sẽ uống một cốc nước rồi làm 3 câu tự kiểm tra."
              onChange={(e) => set('urge_plan', e.target.value)}
            />
            <span className="hint">Câu này hiện ở trang Khoan đã đúng lúc bạn muốn lướt, vì kế hoạch gắn với một tình huống cụ thể dễ làm theo hơn lời hứa chung chung.</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="s-alts">Việc thay thế của bạn</label>
            <textarea id="s-alts" className="textarea" rows={3} value={altsText} placeholder={'Mỗi dòng một việc từ 2 đến 5 phút'} onChange={(e) => setAltsText(e.target.value)} />
            <span className="hint">Tối đa 5 dòng. Để trống thì web dùng các gợi ý có sẵn.</span>
          </div>
          <label className="row" style={{ padding: 0 }}>
            <input type="checkbox" className="check" checked={draft.streak_on} onChange={(e) => set('streak_on', e.target.checked)} />
            <span>
              Hiện chuỗi không lướt ở trang Hôm nay
              <span className="hint" style={{ display: 'block' }}>Tắt nếu bạn muốn giảm lướt từ từ thay vì tính chuỗi. Tắt rồi bật lại vẫn giữ kỷ lục.</span>
            </span>
          </label>
          <p className="hint">
            Muốn trang Khoan đã tự hiện khi bạn mở một ứng dụng? Xem cách làm ở <Link to="/environment#gate">Dọn môi trường</Link>.
          </p>
        </section>

        <div>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu thiết lập'}</button>
        </div>
      </form>

      <section className="settings-group" style={{ marginTop: 32 }} aria-label="Dữ liệu và tài khoản">
        <h2>Dữ liệu và tài khoản</h2>
        <p className="muted">Đăng nhập bằng {session?.user.email}.</p>
        <div className="cluster">
          <button type="button" className="btn btn-secondary" onClick={exportCsv} disabled={entries.length === 0}>
            <IconDownload size={18} />
            Xuất các phiên học (CSV)
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => void signOut()}>
            <IconLogout size={18} />
            Đăng xuất
          </button>
        </div>
        <p className="hint">Dữ liệu của bạn chỉ bạn xem được. Bạn có thể xóa vĩnh viễn tài khoản cùng mọi dữ liệu bất cứ lúc nào.</p>
        <p className="hint">
          <Link to="/reset-password">Đổi mật khẩu</Link> · <Link to="/privacy">Quyền riêng tư</Link> · <Link to="/terms">Điều khoản sử dụng</Link>
        </p>
        <div>
          <button type="button" className="btn btn-danger" onClick={() => { setDelText(''); setDelOpen(true); }}>
            Xóa tài khoản và dữ liệu
          </button>
        </div>
      </section>
      <Dialog open={delOpen} onClose={() => setDelOpen(false)} title="Xóa tài khoản và dữ liệu?">
        <div className="stack">
          <p>
            Toàn bộ lĩnh vực, việc, phiên học, lịch, nhật ký lướt và thiết lập của bạn sẽ bị xóa vĩnh viễn. Không thể hoàn tác. Nếu cần giữ lại, hãy xuất CSV trước.
          </p>
          <div className="field">
            <label className="label" htmlFor="del-confirm">Gõ XÓA để xác nhận</label>
            <input id="del-confirm" className="input" data-autofocus autoComplete="off" value={delText} onChange={(e) => setDelText(e.target.value)} />
          </div>
          <div className="cluster">
            <button
              type="button"
              className="btn btn-danger"
              disabled={delBusy || delText.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '') !== 'xoa'}
              onClick={() => void removeAccount()}
            >
              {delBusy ? 'Đang xóa…' : 'Xóa vĩnh viễn'}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setDelOpen(false)}>Giữ lại</button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
