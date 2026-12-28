/* money-input.js: جداکننده‌ی سه‌رقمی برای فیلدهای مبلغ
 * هر <input data-money> هنگام تایپ، خودکار 2,000,000 می‌شود و زیرش خوانده‌ی فارسی («۲ میلیون تومان») می‌آید،
 * تا تعداد صفرها همیشه مشخص باشد. ارقام فارسی/عربی هم پذیرفته می‌شوند.
 * مقدار واقعی را با moneyValue(input) بخوان (بدون کاما؛ رشته‌ی خالی اگر چیزی ننوشته).
 * بعد از لود شدن، فیلدهایی که بعداً (مثلاً داخل دیالوگ) ساخته شوند هم خودکار فعال می‌شوند.
 */
(function () {
    const FA = '۰۱۲۳۴۵۶۷۸۹', AR = '٠١٢٣٤٥٦٧٨٩';
    const latin = s => String(s == null ? '' : s)
        .replace(/[۰-۹]/g, d => FA.indexOf(d))
        .replace(/[٠-٩]/g, d => AR.indexOf(d))
        .replace(/[٫]/g, '.');                       // ممیز فارسی

    // فقط رقم و حداکثر یک ممیز؛ کاما و هر چیز دیگر حذف
    function clean(s) {
        s = latin(s).replace(/[^0-9.]/g, '');
        const i = s.indexOf('.');
        if (i !== -1) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '');
        return s;
    }
    function group(s) {                              // "2000000.5" → "2,000,000.5"
        const i = s.indexOf('.');
        const int = (i === -1 ? s : s.slice(0, i)).replace(/^0+(?=\d)/, '');
        const frac = i === -1 ? '' : s.slice(i);
        return int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + frac;
    }
    const faNum = n => Number(n).toLocaleString('fa-IR', { useGrouping: false });

    // 2500000 → «۲ میلیون و ۵۰۰ هزار تومان»
    function moneyWords(n) {
        n = Math.floor(Number(n));
        if (!(n > 0)) return '';
        const parts = [];
        const units = [[1e12, 'هزار میلیارد'], [1e9, 'میلیارد'], [1e6, 'میلیون'], [1e3, 'هزار']];
        let rest = n;
        for (const [v, name] of units) {
            if (rest >= v) { parts.push(`${faNum(Math.floor(rest / v))} ${name}`); rest %= v; }
        }
        if (rest > 0) parts.push(faNum(rest));
        return parts.join(' و ') + ' تومان';
    }

    function hintOf(el) {
        let h = el.nextElementSibling;
        if (!h || !h.hasAttribute('data-money-hint')) {
            h = document.createElement('div');
            h.setAttribute('data-money-hint', '');
            h.className = 'cs-hint';
            h.style.cssText = 'margin:-6px 0 10px; font-weight:700; min-height:1.2em;';
            el.insertAdjacentElement('afterend', h);
        }
        return h;
    }

    function render(el, keepCaret) {
        const before = el.value;
        const caret = el.selectionStart == null ? before.length : el.selectionStart;
        // چند «رقم» قبل از مکان‌نما بوده؟
        const digitsBefore = clean(before.slice(0, caret)).length;
        const raw = clean(before);
        const shown = group(raw);
        if (shown !== before) {
            el.value = shown;
            if (keepCaret) {
                let pos = 0, seen = 0;
                while (pos < shown.length && seen < digitsBefore) { if (/[0-9.]/.test(shown[pos])) seen++; pos++; }
                try { el.setSelectionRange(pos, pos); } catch (e) { /* برخی مرورگرها */ }
            }
        }
        hintOf(el).textContent = moneyWords(raw);
    }

    function init(el) {
        if (el.__money) return;
        el.__money = true;
        if (el.type !== 'text') el.type = 'text';
        el.setAttribute('inputmode', 'decimal');
        el.setAttribute('dir', 'ltr');
        el.setAttribute('autocomplete', 'off');
        el.addEventListener('input', () => render(el, true));
        el.addEventListener('blur', () => render(el, false));
        render(el, false);                           // مقدار اولیه (مثلاً هنگام ویرایش)
    }

    window.initMoneyInputs = function (root) {
        (root || document).querySelectorAll('input[data-money]').forEach(init);
    };
    // مقدار خام (بدون کاما)، «' '» اگر خالی
    window.moneyValue = function (el) {
        return el ? clean(el.value) : '';
    };
    window.moneyWords = moneyWords;

    function boot() {
        window.initMoneyInputs(document);
        new MutationObserver(muts => {
            for (const m of muts) m.addedNodes.forEach(n => {
                if (n.nodeType !== 1) return;
                if (n.matches && n.matches('input[data-money]')) init(n);
                if (n.querySelectorAll) n.querySelectorAll('input[data-money]').forEach(init);
            });
        }).observe(document.body, { childList: true, subtree: true });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
