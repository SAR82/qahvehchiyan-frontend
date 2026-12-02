const CH = {};   // آخرین داده‌ی هر نمودار، برای رسم دوباره با تغییر اندازه یا تم
const CH_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const CH_WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const CH_WD_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];   // حرف اول روزها، نام کامل در راهنمای هنگام نگه‌داشتن ماوس
const chFa = n => Number(n).toLocaleString('fa-IR', { maximumFractionDigits: 1 });
const chCss = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const chPad = n => String(n).padStart(2, '0');
const chIso = d => `${d.getFullYear()}-${chPad(d.getMonth() + 1)}-${chPad(d.getDate())}`;
const chVisible = el => !!el && el.offsetParent !== null;

// ---------- ابزارهای مشترک ----------
// واحد نمایش: میلیون، هزار یا تومان، بر اساس بزرگ‌ترین مقدار
function chUnit(max) {
    return max >= 1e6 ? { div: 1e6, name: 'میلیون تومان' }
        : max >= 1e3 ? { div: 1e3, name: 'هزار تومان' }
        : { div: 1, name: 'تومان' };
}
function chNiceStep(max, ticks) {
    if (max <= 0) return 1;
    const raw = max / ticks, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

// سری روزانه را به روز/هفته/ماه شمسی تبدیل می‌کند: تا ۳۵ روز روزانه، تا ۱۴۰ روز هفتگی (از شنبه)، بیشتر ماهانه
function chBuckets(from, to, rows) {
    const byDay = new Map(rows.map(r => [String(r.d).slice(0, 10), r]));
    const start = new Date(from + 'T12:00:00'), end = new Date(to + 'T12:00:00');
    const span = Math.round((end - start) / 864e5) + 1;
    const mode = span <= 35 ? 'day' : span <= 140 ? 'week' : 'month';
    const buckets = [];
    let cur = null, curKey = null;
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const [jy, jm, jd] = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
        let key, label, title;
        if (mode === 'day') {
            key = chIso(d); label = chFa(jd); title = `${chFa(jd)} ${CH_MONTHS[jm - 1]}`;
        } else if (mode === 'week') {
            const ws = new Date(d);
            ws.setDate(d.getDate() - ((d.getDay() + 1) % 7));
            const [, wm, wd] = gregorianToJalali(ws.getFullYear(), ws.getMonth() + 1, ws.getDate());
            key = chIso(ws); label = `${chFa(wd)} ${CH_MONTHS[wm - 1]}`; title = `هفته‌ی ${label}`;
        } else {
            key = `${jy}-${jm}`; label = CH_MONTHS[jm - 1]; title = `${CH_MONTHS[jm - 1]} ${chFa(jy).replace(/٬/g, '')}`;
        }
        if (key !== curKey) { cur = { label, title, income: 0, expense: 0, inventory: 0 }; buckets.push(cur); curKey = key; }
        const r = byDay.get(chIso(d));
        if (r) { cur.income += Number(r.income); cur.expense += Number(r.expense); cur.inventory += Number(r.inventory); }
    }
    return { mode, buckets };
}

// مقیاس‌های یک نمودار ستونی/خطی سمت‌راست‌چین (زمان از راست به چپ، محور عمودی سمت راست)
function chAxes(w, h, lo, hi, n, m) {
    const pw = w - m.l - m.r, ph = h - m.t - m.b, gx = pw / n;
    return {
        pw, ph, gx,
        y: v => m.t + ph - ((v - lo) / (hi - lo)) * ph,
        cx: i => w - m.r - gx * (i + .5),
    };
}
function chGrid(w, m, y, lo, hi, step, unit) {
    let s = '';
    for (let v = lo; v <= hi + 1e-9; v += step) {
        const isZero = Math.abs(v) < 1e-9;
        s += `<line x1="${m.l}" x2="${w - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${chCss(isZero ? '--ui-tx' : '--ui-line')}" stroke-opacity="${isZero ? .5 : 1}" stroke-width="1"/>`;
        s += `<text x="${w - 4}" y="${y(v) + 4}" font-size="11" text-anchor="start">${chFa(v / unit.div)}</text>`;
    }
    return s;
}
function chLabels(buckets, cx, gx, h) {
    const every = Math.max(1, Math.ceil(38 / gx));
    return buckets.map((b, i) => i % every === 0
        ? `<text x="${cx(i)}" y="${h - 8}" font-size="11" text-anchor="middle">${b.label}</text>` : '').join('');
}

// ---------- نمودار ۱: درآمد و هزینه + سود خالص ----------
function chDrawIncExp() {
    const el = $id('chIncExp'), d = CH.fin;
    if (!el || !d || !chVisible(el)) return;
    const B = d.buckets;
    if (B.every(b => b.income === 0 && b.expense === 0)) { el.innerHTML = UI.stateEmpty('داده‌ای در این بازه نیست', ''); $id('chIncExpSub').textContent = ''; return; }
    const w = Math.max(280, el.clientWidth), h = 280, m = { t: 12, r: 44, b: 26, l: 8 };
    const nets = B.map(b => b.income - b.expense);
    const rawMax = Math.max(...B.map(b => Math.max(b.income, b.expense)), 1), rawMin = Math.min(0, ...nets);
    const unit = chUnit(Math.max(rawMax, -rawMin));
    const step = chNiceStep(Math.max(rawMax, -rawMin), 4);
    const hi = Math.ceil(rawMax / step) * step, lo = rawMin < 0 ? Math.floor(rawMin / step) * step : 0;
    const { gx, y, cx } = chAxes(w, h, lo, hi, B.length, m);
    const bw = Math.min(12, gx * .36);
    let s = `<svg viewBox="0 0 ${w} ${h}" style="direction:rtl" role="img" aria-label="نمودار درآمد، هزینه و سود خالص">` + chGrid(w, m, y, lo, hi, step, unit);
    B.forEach((b, i) => {
        const f = v => `${chFa(v / unit.div)} ${unit.name}`;
        s += `<rect x="${cx(i) - bw - 1}" y="${y(b.income)}" width="${bw}" height="${Math.max(0, y(0) - y(b.income))}" rx="2" fill="${chCss('--ui-ok')}"><title>${b.title}، درآمد ${f(b.income)}</title></rect>`;
        s += `<rect x="${cx(i) + 1}" y="${y(b.expense)}" width="${bw}" height="${Math.max(0, y(0) - y(b.expense))}" rx="2" fill="${chCss('--ui-brick')}"><title>${b.title}، هزینه ${f(b.expense)}</title></rect>`;
    });
    s += `<polyline points="${nets.map((v, i) => `${cx(i)},${y(v)}`).join(' ')}" fill="none" stroke="${chCss('--ui-head')}" stroke-width="2" stroke-linejoin="round"/>`;
    const last = nets.length - 1;
    s += `<circle cx="${cx(last)}" cy="${y(nets[last])}" r="4" fill="${chCss('--ui-head')}"><title>${B[last].title}، سود خالص ${chFa(nets[last] / unit.div)} ${unit.name}</title></circle>`;
    s += chLabels(B, cx, gx, h);
    el.innerHTML = s + '</svg>';
    $id('chIncExpSub').textContent = `${unit.name}، ${d.mode === 'day' ? 'روزانه' : d.mode === 'week' ? 'هفتگی' : 'ماهانه'}`;
}

// ---------- نمودار ۸: هزینه‌ی خرید انبار ----------
function chDrawPurch() {
    const el = $id('chPurch'), d = CH.fin;
    if (!el || !d || !chVisible(el)) return;
    const B = d.buckets, sub = $id('chPurchSub');
    if (B.every(b => b.inventory === 0)) { el.innerHTML = UI.stateEmpty('در این بازه خریدی برای انبار ثبت نشده', ''); sub.textContent = ''; return; }
    const w = Math.max(280, el.clientWidth), h = 230, m = { t: 22, r: 44, b: 26, l: 24 };
    const vals = B.map(b => b.inventory), max = Math.max(...vals);
    const unit = chUnit(max), step = chNiceStep(max, 4), hi = Math.ceil(max / step) * step;
    const { gx, y, cx } = chAxes(w, h, 0, hi, B.length, m);
    const pts = vals.map((v, i) => [cx(i), y(v)]);
    let s = `<svg viewBox="0 0 ${w} ${h}" style="direction:rtl" role="img" aria-label="نمودار هزینه‌ی خرید انبار">` + chGrid(w, m, y, 0, hi, step, unit);
    if (pts.length > 1) {
        s += `<path d="M${pts[0][0]},${y(0)} ${pts.map(p => `L${p[0]},${p[1]}`).join(' ')} L${pts[pts.length - 1][0]},${y(0)} Z" fill="${chCss('--ui-brass')}" fill-opacity=".18"/>`;
        s += `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${chCss('--ui-brass-d')}" stroke-width="2.5" stroke-linejoin="round"/>`;
    }
    const li = pts.length - 1;
    pts.forEach((p, i) => {
        s += `<circle cx="${p[0]}" cy="${p[1]}" r="${i === li ? 5 : 3}" fill="${chCss(i === li ? '--ui-head' : '--ui-brass-d')}"><title>${B[i].title}: ${chFa(vals[i] / unit.div)} ${unit.name}</title></circle>`;
    });
    s += `<text x="${pts[li][0]}" y="${pts[li][1] - 10}" font-size="12" text-anchor="middle" style="fill:${chCss('--ui-head')};font-weight:800">${chFa(vals[li] / unit.div)}</text>`;
    s += chLabels(B, cx, gx, h);
    el.innerHTML = s + '</svg>';
    const total = vals.reduce((x, y) => x + y, 0);
    const note = `${unit.name}، ${d.mode === 'day' ? 'روزانه' : d.mode === 'week' ? 'هفتگی' : 'ماهانه'}. جمع بازه: ${chFa(total / unit.div)}`;
    sub.textContent = note;
}

// ---------- نمودار ۲: هزینه‌ها بر اساس دسته ----------
function chDrawCats(byCategory) {
    const box = $id('chCats');
    if (!box) return;
    const ex = (byCategory || []).filter(r => r.type === 'expense' && Number(r.total) > 0)
        .map(r => ({ name: r.name, v: Number(r.total) })).sort((a, b) => b.v - a.v);
    if (ex.length === 0) { box.innerHTML = UI.stateEmpty('هزینه‌ای در این بازه نیست', ''); return; }
    const total = ex.reduce((s, r) => s + r.v, 0);
    const rows = ex.slice(0, 6);
    const rest = ex.slice(6).reduce((s, r) => s + r.v, 0);
    if (rest > 0) rows.push({ name: 'سایر', v: rest, muted: true });
    box.innerHTML = rows.map(r => html`<div class="ch-hbar">
        <span class="ch-name" title="${r.name}">${r.name}</span>
        <span class="ch-track"><span class="ch-fill${r.muted ? ' ch-muted' : ''}" style="width:${Math.round(r.v / rows[0].v * 100)}%"></span></span>
        <span class="ch-val">${chFa(Math.round(r.v / total * 100))}٪ <span class="ch-sub">(${money(Math.round(r.v))})</span></span></div>`).join('');
}

// ---------- بارگذاری نمودارهای تب «سود و زیان» ----------
async function loadFinanceCharts(range, summary) {
    chDrawCats(summary.by_category);
    try {
        const s = await api.get(`/financial-summary/series?from=${range.from}&to=${range.to}`);
        CH.fin = chBuckets(range.from, range.to, s.rows);
        chDrawIncExp(); chDrawPurch();
    } catch (err) {
        ['chIncExp', 'chPurch'].forEach(id => { $id(id).innerHTML = UI.stateError(err.message); });
    }
}

// ---------- نمودار ۴: پرفروش‌ترین محصولات ----------
let chProdMetric = 'qty';
function chProdLoad(products) { CH.prod = products || []; chDrawProd(); }
function chDrawProd() {
    const box = $id('chProd');
    if (!box || !CH.prod) return;
    if (CH.prod.length === 0) { box.innerHTML = UI.stateEmpty('داده‌ای در این بازه نیست', ''); return; }
    const rows = CH.prod.map(p => ({ name: p.name, v: Number(chProdMetric === 'qty' ? p.total_quantity : p.total_revenue) }))
        .sort((a, b) => b.v - a.v).slice(0, 8);
    const max = Math.max(rows[0].v, 1), unit = chProdMetric === 'amt' ? chUnit(max) : { div: 1, name: '' };
    box.innerHTML = rows.map((r, i) => html`<div class="ch-hbar">
        <span class="ch-name" title="${r.name}">${r.name}</span>
        <span class="ch-track"><span class="ch-fill${i === 0 ? ' ch-top' : ''}" style="width:${Math.round(r.v / max * 100)}%"></span></span>
        <span class="ch-val">${chFa(r.v / unit.div)}</span></div>`).join('')
        + html`<div class="ch-sub" style="margin-top:6px;">${chProdMetric === 'qty' ? 'تعداد فروش در بازه' : `مبلغ فروش (${unit.name})`}</div>`;
}

// ---------- نمودار ۷: ساعت‌های شلوغ و روزهای هفته ----------
let chBusyView = 'hour';
function chBusyLoad(r) { CH.busy = r; chDrawBusy(); }
function chDrawBusy() {
    const box = $id('chBusy'), sub = $id('chBusySub');
    if (!box || !CH.busy) return;
    let data;
    if (chBusyView === 'hour') {
        const hs = CH.busy.hours, nz = hs.filter(x => x.orders > 0);
        if (nz.length === 0) { box.innerHTML = UI.stateEmpty('سفارش پرداخت‌شده‌ای در این بازه نیست', ''); sub.textContent = ''; return; }
        const a = Math.max(0, nz[0].hour - 1), z = Math.min(23, nz[nz.length - 1].hour + 1);
        data = hs.filter(x => x.hour >= a && x.hour <= z).map(x => ({ label: chFa(x.hour), v: x.orders, full: `ساعت ${chFa(x.hour)}` }));
    } else {
        const ds = CH.busy.weekdays;
        if (ds.every(x => x.orders === 0)) { box.innerHTML = UI.stateEmpty('سفارش پرداخت‌شده‌ای در این بازه نیست', ''); sub.textContent = ''; return; }
        data = ds.map(x => ({ label: CH_WD_SHORT[x.weekday], v: x.orders, full: CH_WEEKDAYS[x.weekday] }));
    }
    const max = Math.max(...data.map(x => x.v)), peak = data.findIndex(x => x.v === max);
    box.innerHTML = data.map((x, i) => `<div class="ch-col"><div class="ch-bar${i === peak ? ' ch-peak' : ''}" style="height:${Math.max(2, x.v / max * 100)}%" title="${x.full}: ${chFa(x.v)} سفارش">${i === peak ? `<em>${chFa(x.v)}</em>` : ''}</div><span>${x.label}</span></div>`).join('');
    sub.textContent = `${chBusyView === 'hour' ? 'شلوغ‌ترین ساعت' : 'شلوغ‌ترین روز'}: ${data[peak].full} (${chFa(max)} سفارش، مجموع بازه)`;
}

// ========== فیلتر تب «تراکنش‌ها» ==========
// فیلترهای اعمال‌شده (تاریخ‌ها ISO، خالی = بدون محدودیت)
let finApplied = { from: '', to: '', type: '', category: '' };

function finFilterQuery() {
    const q = [];
    if (finApplied.from) q.push(`from=${finApplied.from}`);
    if (finApplied.to) q.push(`to=${finApplied.to}`);
    if (finApplied.type) q.push(`type=${finApplied.type}`);
    if (finApplied.category) q.push(`category=${encodeURIComponent(finApplied.category)}`);
    return q.length ? '&' + q.join('&') : '';
}

// لیست دسته‌های کافه (شامل «خرید انبار» و دسته‌هایی که مالک ساخته)؛ انتخاب فعلی حفظ می‌شود
async function fillFinCategoryFilter() {
    const sel = $id('finCat');
    if (!sel) return;
    try {
        const rows = await api.get('/financial-categories/all');
        const keep = sel.value;
        const names = [...new Set(rows.map(r => r.name))];
        sel.innerHTML = html`<option value="">همه‌ی دسته‌ها</option>${names.map(n => html`<option value="${n}">${n}</option>`)}`.toString();
        if (names.includes(keep)) sel.value = keep;
    } catch (err) { /* فهرست دسته اختیاری است؛ فیلتر بدون آن هم کار می‌کند */ }
}

function applyFinFilters() {
    const fromRaw = $id('finFrom').value.trim(), toRaw = $id('finTo').value.trim();
    const from = fromRaw ? jalaliInputToGregorianISO(fromRaw) : '';
    const to = toRaw ? jalaliInputToGregorianISO(toRaw) : '';
    if ((fromRaw && !from) || (toRaw && !to)) { UI.toast('تاریخ نامعتبر است.', 'err'); return; }
    if (from && to && from > to) { UI.toast('تاریخ شروع باید قبل از تاریخ پایان باشد.', 'err'); return; }
    finApplied = { from, to, type: $id('finType').value, category: $id('finCat').value };
    loadFinanceTransactions(1);
}
function resetFinFilters() {
    ['finFrom', 'finTo', 'finType', 'finCat'].forEach(id => { $id(id).value = ''; });
    finApplied = { from: '', to: '', type: '', category: '' };
    loadFinanceTransactions(1);
}

function initManageCharts() {
    // کلیدهای تعداد/مبلغ و ساعت/روز هفته
    document.addEventListener('click', e => {
        const p = e.target.closest('[data-ch-prod]');
        if (p) {
            chProdMetric = p.dataset.chProd;
            p.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === p)));
            return chDrawProd();
        }
        const v = e.target.closest('[data-ch-busy]');
        if (v) {
            chBusyView = v.dataset.chBusy;
            v.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === v)));
            chDrawBusy();
        }
    });

    // رسم دوباره با تغییر اندازه‌ی پنجره یا تم (رنگ‌ها از متغیرهای CSS خوانده می‌شوند)
    function chRedrawAll() { chDrawIncExp(); chDrawPurch(); chDrawProd(); chDrawBusy(); }
    let chResizeTimer;
    window.addEventListener('resize', () => { clearTimeout(chResizeTimer); chResizeTimer = setTimeout(chRedrawAll, 100); });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', chRedrawAll);
    new MutationObserver(chRedrawAll).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    $id('finApply').addEventListener('click', applyFinFilters);
    $id('finReset').addEventListener('click', resetFinFilters);
    $id('finType').addEventListener('change', applyFinFilters);
    $id('finCat').addEventListener('change', applyFinFilters);
}
