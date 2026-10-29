// الگوریتم استاندارد تبدیل تقویم میلادی↔شمسی (بدون نیاز به کتابخانه‌ی خارجی)

function gregorianToJalali(gy, gm, gd) {
    const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    let jy, jm, jd, gy2, days;
    gy2 = (gm > 2) ? (gy + 1) : gy;
    days = 355666 + (365 * gy) + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + g_d_m[gm - 1];
    jy = -1595 + (33 * Math.floor(days / 12053));
    days %= 12053;
    jy += 4 * Math.floor(days / 1461);
    days %= 1461;
    if (days > 365) {
        jy += Math.floor((days - 1) / 365);
        days = (days - 1) % 365;
    }
    if (days < 186) {
        jm = 1 + Math.floor(days / 31);
        jd = 1 + (days % 31);
    } else {
        jm = 7 + Math.floor((days - 186) / 30);
        jd = 1 + ((days - 186) % 30);
    }
    return [jy, jm, jd];
}

function jalaliToGregorian(jy, jm, jd) {
    let gy, gm, gd, days;
    jy += 1595;
    days = -355668 + (365 * jy) + (Math.floor(jy / 33) * 8) + Math.floor(((jy % 33) + 3) / 4) + jd +
        ((jm < 7) ? (jm - 1) * 31 : ((jm - 7) * 30) + 186);
    gy = 400 * Math.floor(days / 146097);
    days %= 146097;
    if (days > 36524) {
        gy += 100 * Math.floor(--days / 36524);
        days %= 36524;
        if (days >= 365) days++;
    }
    gy += 4 * Math.floor(days / 1461);
    days %= 1461;
    if (days > 365) {
        gy += Math.floor((days - 1) / 365);
        days = (days - 1) % 365;
    }
    gd = days + 1;
    const sal_a = [0, 31, ((gy % 4 === 0 && gy % 100 !== 0) || (gy % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    for (gm = 0; gm < 13; gm++) {
        const v = sal_a[gm];
        if (gd <= v) break;
        gd -= v;
    }
    return [gy, gm, gd];
}

const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
function toPersianDigits(str) {
    return String(str).replace(/[0-9]/g, d => persianDigits[d]);
}

// تبدیل یک تاریخ/زمان ISO که از بک‌اند میاد به رشته‌ی شمسی قابل‌نمایش
function formatJalali(isoString, withTime = false) {
    if (!isoString) return '-';
    const d = new Date(isoString);
    const [jy, jm, jd] = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const datePart = `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
    if (!withTime) return toPersianDigits(datePart);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return toPersianDigits(`${datePart} - ساعت ${hh}:${mm}`);
}

// تبدیل ورودی متنی شمسی به‌فرم ۱۴۰۵/۰۱/۰۱ به رشته‌ی میلادی برای فرستادن به بک‌اند
function jalaliInputToGregorianISO(jalaliStr) {
    const parts = jalaliStr.trim().replace(/[۰-۹]/g, d => persianDigits.indexOf(d)).split('/').map(n => parseInt(n, 10));
    if (parts.length !== 3 || parts.some(isNaN)) return null;
    const [jy, jm, jd] = parts;
    const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
    return `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
}

function todayJalaliString() {
    const now = new Date();
    const [jy, jm, jd] = gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
    return `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
}

// بازه‌ی «این ماه» شمسی: از روز اول ماه شمسی جاری تا امروز (هر دو به‌صورت تاریخ میلادی ISO)
function jalaliMonthRange(now = new Date()) {
    const pad = n => String(n).padStart(2, '0');
    const [jy, jm] = gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const [gy, gm, gd] = jalaliToGregorian(jy, jm, 1);
    return {
        from: `${gy}-${pad(gm)}-${pad(gd)}`,
        to: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
        label: `${jy}/${pad(jm)}`,
    };
}

// ---------- انتخابگر تاریخ شمسی ----------
const JALALI_MONTH_NAMES = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const JALALI_WEEKDAY_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

// تعداد روزهای ماه شمسی (اسفند فقط در سال کبیسه ۳۰ روز است)
function jalaliMonthLength(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    const [gy, gm, gd] = jalaliToGregorian(jy, 12, 30);
    const [ry, rm, rd] = gregorianToJalali(gy, gm, gd);
    return (ry === jy && rm === 12 && rd === 30) ? 30 : 29;
}

// اندیس روز هفته با شروع از شنبه (۰ = شنبه ... ۶ = جمعه)
function jalaliWeekdayIndex(jy, jm, jd) {
    const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
    return (new Date(gy, gm - 1, gd).getDay() + 1) % 7;
}

function parseJalaliParts(str) {
    if (!str) return null;
    const parts = str.trim().replace(/[۰-۹]/g, d => persianDigits.indexOf(d)).split('/').map(n => parseInt(n, 10));
    if (parts.length !== 3 || parts.some(isNaN)) return null;
    return parts;
}

// استایل تقویم داخل همین فایل تزریق می‌شود تا به کش css/style.css (و sw.js) وابسته نباشد
const JALALI_PICKER_CSS = `
input[data-jalali-picker]{cursor:pointer}
.jp-popup{display:none;position:absolute;z-index:1000;width:288px;padding:12px;background:#fff;border:1px solid var(--line,#E0D6C4);border-radius:10px;box-shadow:0 10px 30px rgba(28,20,16,.2);direction:rtl;font-size:14px}
.jp-popup *{box-sizing:border-box}
.jp-popup .jp-head{display:flex;gap:6px;align-items:center;margin-bottom:10px}
.jp-popup select{flex:1;width:auto;min-width:0;margin:0;padding:7px 8px;font-size:13px}
.jp-popup button{width:auto;margin:0;padding:0;transition:none}
.jp-popup .jp-nav{flex:none;width:34px;height:34px;font-size:20px;line-height:1;border-radius:6px;background:var(--espresso,#1C1410);color:var(--paper,#FAF7F2)}
.jp-popup .jp-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;text-align:center}
.jp-popup .jp-weekdays{margin-bottom:4px;font-size:12px;font-weight:700;color:var(--brass-dark,#8C6A3F)}
.jp-popup .jp-day{height:36px;font-size:14px;font-weight:400;border-radius:6px;background:transparent;color:var(--espresso-light,#3D2E22)}
.jp-popup .jp-day:hover{background:var(--paper-dim,#F0EBE1)}
.jp-popup .jp-day.jp-today{outline:1px solid var(--brass,#B08856);outline-offset:-1px}
.jp-popup .jp-day.jp-selected,.jp-popup .jp-day.jp-selected:hover{background:var(--espresso,#1C1410);color:var(--paper,#FAF7F2);font-weight:700}
.jp-popup .jp-foot{display:flex;justify-content:space-between;margin-top:10px;padding-top:8px;border-top:1px solid var(--line,#E0D6C4)}
.jp-popup .jp-link{padding:6px 10px;font-size:13px;border-radius:6px;background:transparent;color:var(--brass-dark,#8C6A3F)}
.jp-popup .jp-link:hover{background:var(--paper-dim,#F0EBE1)}
.jp-popup .jp-clear{color:var(--brick,#8B4A3B)}
`;

function injectJalaliPickerStyles() {
    if (document.getElementById('jp-styles')) return;
    const style = document.createElement('style');
    style.id = 'jp-styles';
    style.textContent = JALALI_PICKER_CSS;
    document.head.appendChild(style);
}

const jalaliPicker = (() => {
    let el = null;
    let input = null;
    let viewY = 0;
    let viewM = 0;
    const pad = n => String(n).padStart(2, '0');

    function todayParts() {
        const n = new Date();
        return gregorianToJalali(n.getFullYear(), n.getMonth() + 1, n.getDate());
    }

    function build() {
        el = document.createElement('div');
        el.className = 'jp-popup';
        el.addEventListener('click', onClick);
        el.addEventListener('change', onChange);
        document.body.appendChild(el);
    }

    function render() {
        const [ty, tm, td] = todayParts();
        const sel = parseJalaliParts(input.value);
        const len = jalaliMonthLength(viewY, viewM);
        const offset = jalaliWeekdayIndex(viewY, viewM, 1);

        const monthOpts = JALALI_MONTH_NAMES.map((n, i) =>
            `<option value="${i + 1}" ${i + 1 === viewM ? 'selected' : ''}>${n}</option>`).join('');

        let yearOpts = '';
        for (let y = viewY - 8; y <= viewY + 8; y++) {
            yearOpts += `<option value="${y}" ${y === viewY ? 'selected' : ''}>${toPersianDigits(y)}</option>`;
        }

        let cells = '';
        for (let i = 0; i < offset; i++) cells += '<span class="jp-empty"></span>';
        for (let d = 1; d <= len; d++) {
            const isSel = sel && sel[0] === viewY && sel[1] === viewM && sel[2] === d;
            const isToday = ty === viewY && tm === viewM && td === d;
            cells += `<button type="button" class="jp-day${isSel ? ' jp-selected' : ''}${isToday ? ' jp-today' : ''}" data-act="day" data-d="${d}">${toPersianDigits(d)}</button>`;
        }

        el.innerHTML = `
            <div class="jp-head">
                <button type="button" class="jp-nav" data-act="prev" aria-label="ماه قبل">›</button>
                <select data-act="month">${monthOpts}</select>
                <select data-act="year">${yearOpts}</select>
                <button type="button" class="jp-nav" data-act="next" aria-label="ماه بعد">‹</button>
            </div>
            <div class="jp-grid jp-weekdays">${JALALI_WEEKDAY_SHORT.map(w => `<span>${w}</span>`).join('')}</div>
            <div class="jp-grid">${cells}</div>
            <div class="jp-foot">
                <button type="button" class="jp-link" data-act="today">امروز</button>
                <button type="button" class="jp-link jp-clear" data-act="clear">پاک کردن</button>
            </div>`;
    }

    function position() {
        const r = input.getBoundingClientRect();
        const w = el.offsetWidth || 280;
        let left = r.left + window.scrollX;
        left = Math.min(left, window.scrollX + document.documentElement.clientWidth - w - 8);
        left = Math.max(left, window.scrollX + 8);
        el.style.top = (r.bottom + window.scrollY + 4) + 'px';
        el.style.left = left + 'px';
    }

    function setValue(jy, jm, jd) {
        input.value = toPersianDigits(`${jy}/${pad(jm)}/${pad(jd)}`);
        input.dispatchEvent(new Event('change', { bubbles: true }));
        close();
    }

    function onClick(e) {
        const btn = e.target.closest('[data-act]');
        if (!btn || btn.tagName === 'SELECT') return;
        const act = btn.dataset.act;

        if (act === 'day') return setValue(viewY, viewM, Number(btn.dataset.d));
        if (act === 'today') { const [y, m, d] = todayParts(); return setValue(y, m, d); }
        if (act === 'clear') {
            input.value = '';
            input.dispatchEvent(new Event('change', { bubbles: true }));
            return close();
        }
        if (act === 'prev') { viewM--; if (viewM < 1) { viewM = 12; viewY--; } }
        if (act === 'next') { viewM++; if (viewM > 12) { viewM = 1; viewY++; } }
        render();
    }

    function onChange(e) {
        const act = e.target.dataset && e.target.dataset.act;
        if (act === 'month') viewM = Number(e.target.value);
        else if (act === 'year') viewY = Number(e.target.value);
        else return;
        render();
    }

    function open(target) {
        if (!el) build();
        if (input === target && el.style.display === 'block') return;
        input = target;
        const sel = parseJalaliParts(input.value);
        const [y, m] = sel ? [sel[0], sel[1]] : todayParts();
        viewY = y;
        viewM = Math.min(Math.max(m, 1), 12);
        render();
        el.style.display = 'block';
        position();
    }

    function close() {
        if (el) el.style.display = 'none';
    }

    function isOpen() { return !!el && el.style.display === 'block'; }
    function contains(node) { return !!el && el.contains(node); }
    function currentInput() { return input; }

    return { open, close, isOpen, contains, currentInput };
})();

function initJalaliPickers(root = document) {
    injectJalaliPickerStyles();
    root.querySelectorAll('input[data-jalali-picker]').forEach(inp => {
        if (inp.dataset.jpReady) return;
        inp.dataset.jpReady = '1';
        inp.readOnly = true;          // ورودی فقط از روی تقویم انتخاب می‌شود، پس فرمت اشتباه ممکن نیست
        inp.autocomplete = 'off';
        inp.addEventListener('click', () => jalaliPicker.open(inp));
        inp.addEventListener('focus', () => jalaliPicker.open(inp));
    });
}

// بستن با کلیک بیرون از تقویم یا کلید Esc
document.addEventListener('pointerdown', e => {
    if (jalaliPicker.isOpen() && !jalaliPicker.contains(e.target) && e.target !== jalaliPicker.currentInput()) {
        jalaliPicker.close();
    }
});
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') jalaliPicker.close();
});

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initJalaliPickers());
} else {
    initJalaliPickers();
}