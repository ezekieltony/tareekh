const E = (() => {
  const SAV = 0.03,
    mi = (r) => (1 + r) ** (1 / 12) - 1,
    share = (l) => (l > 6 ? 1 : l > 3 ? 0.5 : 0);
  const grow = (b, m, r, n) => {
    const i = mi(r);
    for (let k = 0; k < n; k++) b = b * (1 + i) + m;
    return b;
  };
  const series = (b, m, n, d) => {
    const o = [b];
    for (let k = 0; k < n; k++) {
      const s = share(n - k);
      b = b * (1 + s * mi(d) + (1 - s) * mi(SAV)) + m;
      o.push(b);
    }
    return o;
  };
  const glide = (b, m, n, d) => series(b, m, n, d)[n];
  const need = (T, b, n, d) => {
    const z = glide(b, 0, n, d);
    return Math.max(0, (T - z) / (glide(b, 1, n, d) - z));
  };
  const wait = (b, m, from, price, d) => {
    for (let k = from; k <= from + 60; k++) if (glide(b, m, k, d) >= price(k) - 0.5) return k;
    return null;
  };
  const ceil5 = (x) => Math.ceil(x / 5 - 1e-9) * 5;
  const cap = (S, n) => (n > 12 ? (S * (n - 12)) / 0.35 : 0);
  function start(q) {
    const price = (k) => q.P * (1 + q.g) ** (k / 12),
      T = price(q.n),
      end = glide(q.B, q.M, q.n, q.d),
      nd = need(T, q.B, q.n, q.d);
    return {
      T,
      end,
      gap: T - end,
      ok: end >= T - 0.5,
      save: ceil5(nd),
      wait: wait(q.B, q.M, q.n, price, q.d),
      early: (() => {
        for (let k = 1; k <= q.n; k++) if (glide(q.B, q.M, k, q.d) >= price(k) - 0.5) return k;
        return null;
      })(),
      cheap: end / (1 + q.g) ** (q.n / 12),
      cap: Math.min(cap(q.S, q.n), q.B),
    };
  }
  function shock(id, p, v) {
    const t = v.t,
      left = p.n - t,
      base = (k) => p.P * (1 + p.g) ** (k / 12),
      hist = series(p.B, p.A, p.n, p.d).slice(0, t + 1);
    let b = hist[t],
      A = p.A,
      d = p.d,
      price = base,
      o = { id, t, left, hist, pre: b };
    const mixAt = (l) => {
      const s = share(l);
      return { eq: 0, debt: s, sav: 1 - s };
    };
    o.before = mixAt(left + 1);
    o.after = mixAt(left);
    if ((id == 'dip' || id == 'rally') && v.split) {
      const r = id == 'rally' ? (1 + v.x / 100) ** (12 / t) - 1 : 0.1,
        h = [];
      for (let k = 0; k <= t; k++) h.push(grow(p.B / 2, p.A / 2, r, k) + grow(p.B / 2, p.A / 2, d, k));
      let e = grow(p.B / 2, p.A / 2, r, t);
      const f = grow(p.B / 2, p.A / 2, d, t);
      if (id == 'dip') {
        e *= 1 - v.x / 100;
      }
      b = e + f;
      h[t] = b;
      o.hist = h;
      o.eq = e;
      o.before = { eq: e / b, debt: f / b, sav: 0 };
      const s = id == 'dip' ? v.x / 100 : 0.2,
        T = base(p.n);
      o.table = [
        ['now', need(T, b, left, d)],
        ['down', need(T, b - e * s, left, d), s],
        ['up', need(T, b + e * s, left, d), s],
      ];
    }
    if (id == 'price')
      price = (k) =>
        k <= t
          ? p.P * (1 + v.x / 100) ** (k / 12)
          : p.P * (1 + v.x / 100) ** (t / 12) * (1 + p.g) ** ((k - t) / 12);
    if (id == 'rate') d = Math.max(0, d - v.x / 100);
    if (id == 'live') A = v.x;
    if (id == 'raise') A = p.A + v.x;
    if (id == 'take') b = Math.max(0, b - v.x);
    let t2 = t,
      l2 = left;
    const lead = [];
    if (id == 'job') {
      const k = Math.min(v.x, left - 1);
      for (let j = 0; j < k; j++) {
        const s = share(left - j);
        b = b * (1 + s * mi(d) + (1 - s) * mi(SAV));
        lead.push(b);
      }
      t2 = t + k;
      l2 = left - k;
    }
    const T = price(p.n),
      Tk = (k) => price(t2 + k),
      keepA = id == 'raise' ? p.A : A;
    Object.assign(o, { b, T, price, d, t2, lead, none: series(b, keepA, l2, d) });
    o.short = T - o.none[l2];
    o.need = need(T, b, l2, d);
    o.A = keepA;
    const w = wait(b, A, l2, Tk, d);
    o.wait = w == null ? null : t2 + w;
    if (id == 'raise') {
      o.early = null;
      for (let k = 1; k <= l2; k++)
        if (glide(b, A, k, d) >= Tk(k) - 0.5) {
          o.early = t2 + k;
          break;
        }
      o.newA = A;
    }
    if (id == 'tip') {
      const s = v.x / 100;
      o.table = [
        ['down', need(T, b * (1 - s), left, d), s],
        ['plan', p.A],
        ['up', need(T, b * (1 + s), left, d), s],
      ];
    }
    o.path = (m, end) => series(b, m, end - t2, d);
    return o;
  }
  return { start, shock, glide, need, series, share };
})();

{
  const $ = (i) => document.getElementById(i),
    esc = (s) =>
      String(s).replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
      );
  const rs = (x) => '₹' + Math.round(x).toLocaleString('en-IN'),
    pc = (x) => Math.round(x * 100) + '%';
  const AARAV = { item: 'bike', n: 24, P: 120000, g: 5, B: 40000, M: 3000, S: 0, d: 7 },
    RIYA = { item: 'camera', n: 24, P: 80000, g: 5, B: 60000, M: 0, S: 0, d: 7 };
  const TXT = {
    a: 'Do saal mein bike leni hai, 1.2 lakh ki. 40 hazaar already hai, mahine ka 3 hazaar daal sakta hoon.',
    r: 'I need an 80,000 camera in 2 years. I have 60,000 saved.',
  };
  let q = { ...AARAV },
    fix = 'save',
    sc = 'plan',
    lastS = 'price',
    who = 'A',
    vals = {},
    lang = 'en',
    log = [],
    pick = 'save',
    res,
    plan,
    o;

  const W = {
    ek: 1,
    one: 1,
    do: 2,
    two: 2,
    teen: 3,
    three: 3,
    char: 4,
    chaar: 4,
    four: 4,
    paanch: 5,
    panch: 5,
    five: 5,
    chhe: 6,
    six: 6,
    dedh: 1.5,
    dhai: 2.5,
    das: 10,
    ten: 10,
    barah: 12,
    twelve: 12,
    eighteen: 18,
    athara: 18,
  };
  const NUM = '(\\d[\\d,]*(?:\\.\\d+)?|' + Object.keys(W).join('|') + ')',
    val = (s) => W[s] ?? parseFloat(s.replace(/,/g, ''));
  function parse(s) {
    s = ' ' + s.toLowerCase().replace(/₹|\brs\b\.?|\binr\b/g, ' ') + ' ';
    const r = {};
    const it = s.match(
      /\b(bike|scooter|scooty|laptop|camera|phone|trip|course|wedding|shaadi|deposit|car|tablet|guitar|tv)\b/,
    );
    if (it) r.item = it[1];
    for (const m of s.matchAll(
      new RegExp('\\b' + NUM + '\\s*[- ]?(saal|sal|years?|yrs?|mahine|mahino|months?)\\b', 'g'),
    )) {
      const x = val(m[1]) * (/^(s|y)/.test(m[2]) ? 12 : 1);
      if (x <= 60 && x >= 1) {
        r.n = Math.round(x);
        s = s.replace(m[0], ' ~ ');
        break;
      }
    }
    const am = [];
    for (const c of s.split(/,(?!\d)|;|\.(?=\s)|\n|\band\b|\baur\b|\bbut\b/)) {
      for (const m of c.matchAll(
        new RegExp('\\b' + NUM + '\\s*(lakhs?|lacs?|l|hazaa?r|k|thousand)?\\b', 'g'),
      )) {
        if (!m[2] && W[m[1]]) continue;
        let x = val(m[1]);
        if (m[2]) x *= /^l/.test(m[2]) ? 1e5 : 1e3;
        if (x < 100) continue;
        am.push({
          x,
          k: /mahine|month|monthly|har mah/.test(c)
            ? 'M'
            : /already|saved|save kiy|paas|have|bach|jama|set aside/.test(c)
              ? 'B'
              : 'P',
        });
      }
    }
    for (const k of ['M', 'B', 'P']) {
      const a = am.filter((z) => z.k == k && !z.u);
      if (a.length) {
        const z = k == 'P' ? a.reduce((p, c) => (c.x > p.x ? c : p)) : a[0];
        z.u = 1;
        r[k] = Math.round(z.x);
      }
    }
    return r;
  }

  const F = ['item', 'n', 'P', 'g', 'B', 'M', 'S', 'd'];
  const fill = () =>
    F.forEach((k) => ($(k).value = 'PBMS'.includes(k) ? Number(q[k]).toLocaleString('en-IN') : q[k]));
  function take() {
    const r = {},
      bad = [],
      L = {
        n: [6, 36, 'Months must be 6 to 36.'],
        P: [1000, 5e6, 'Price must be ₹1,000 to ₹50 lakh.'],
        g: [0, 30, 'Price rise must be 0 to 30%.'],
        B: [0, 5e6, 'Check the amount saved.'],
        M: [0, 5e5, 'Check the monthly amount.'],
        S: [0, 5e5, 'Check the spare cash.'],
        d: [0, 12, 'Debt return must be 0 to 12%.'],
      };
    r.item = $('item').value.trim().slice(0, 30) || 'goal';
    for (const k in L) {
      const x = $(k).value.trim() === '' ? NaN : Number($(k).value.replace(/[,₹\s%]/g, ''));
      if (!(x >= L[k][0] && x <= L[k][1])) bad.push(L[k][2]);
      r[k] = k == 'n' ? Math.round(x) : x;
    }
    $('err').textContent = bad.join(' ');
    if (!bad.length) {
      q = r;
      return true;
    }
    return false;
  }

  const SC = {
    price: ['Price jumps'],
    dip: ['Market falls'],
    rally: ['Market rallies'],
    tip: ['Friend’s tip'],
    job: ['Job loss'],
    take: ['Take money out'],
    live: ['Living costs'],
    rate: ['RBI rate cut'],
    raise: ['Raise'],
  };
  function ctl() {
    const N = plan.n,
      c = (x) => Math.max(1, Math.min(N - 1, Math.round(x))),
      bal = (t) => E.series(plan.B, plan.A, N, q.d / 100)[t];
    return {
      price: [c(N / 2), 10, 0, 40, 1, 'Price rise that year', '%'],
      dip: [c(N - 6), 15, 5, 50, 1, 'Market falls by', '%'],
      rally: [c(N / 2), 25, 5, 60, 1, 'Market rises by', '%'],
      tip: [c(N / 2), 20, 5, 50, 1, 'Swing after you move it all', '%'],
      job: [c(N / 2), 2, 1, 6, 1, 'Months without pay', ''],
      take: [
        c((N * 3) / 8),
        Math.min(10000, Math.round(bal(c((N * 3) / 8)) / 2 / 500) * 500),
        0,
        Math.max(500, Math.floor(bal(c((N * 3) / 8)) / 500) * 500),
        500,
        'You take out',
        '₹',
      ],
      live: [
        c(N / 2),
        plan.A > q.M ? q.M : Math.round((plan.A * 0.8) / 50) * 50,
        0,
        Math.max(50, plan.A),
        50,
        'You can now save',
        '₹',
      ],
      rate: [c(N / 4), 0.5, 0.25, 2, 0.25, 'Debt returns drop by', ' points'],
      raise: [c(N / 2), 1000, 250, 10000, 250, 'Extra you can save', '₹'],
    }[sc];
  }
  const fmtv = (x, u) => (u == '₹' ? rs(x) : x + u);

  function drawTop() {
    res = E.start({ ...q, g: q.g / 100, d: q.d / 100 });
    const it = esc(q.item);
    const c = [];
    if (res.ok) {
      c.push(['save', 'Keep going', `${rs(q.M)} a month. Nothing to fix.`]);
      if (res.early && res.early < q.n && res.early >= 6)
        c.push(['early', `Buy in month ${res.early}`, 'Same savings, sooner.']);
    } else {
      c.push(['save', `Save ${rs(res.save - q.M)} more`, `${rs(res.save)} a month. Same ${it}, same date.`]);
      c.push(
        res.wait
          ? [
              'wait',
              `Wait ${res.wait - q.n} month${res.wait - q.n > 1 ? 's' : ''}`,
              `Stay at ${rs(q.M)}. Buy in month ${res.wait} for ${rs(q.P * (1 + q.g / 100) ** (res.wait / 12))}.`,
            ]
          : ['wait', 'Waiting won’t work', 'The price rises faster than you save.', 1],
      );
      c.push(
        res.cheap >= 1000
          ? [
              'cheap',
              'Pick something cheaper',
              `One that costs about ${rs(Math.floor(res.cheap / 100) * 100)} today.`,
            ]
          : ['cheap', 'A cheaper one won’t help', 'There isn’t enough saved yet.', 1],
      );
    }
    c.push([
      'risk',
      res.ok ? 'Equity: no need' : res.cap > 0 ? 'Equity: last resort' : 'Equity: not for this goal',
      res.ok
        ? 'You get there without it.'
        : res.cap > 0
          ? `Up to ${rs(res.cap)}. If it fell 35%, your spare cash could refill it in time.`
          : q.n <= 12
            ? 'A year or less is too short to recover from a fall.'
            : 'You have no spare cash to refill a loss.',
      1,
    ]);
    if (!c.some((x) => x[0] == fix && !x[3])) fix = 'save';
    $('vh').textContent = res.ok ? 'You’re on track' : 'Pick a fix';
    $('fix').innerHTML = c
      .map((x) =>
        x[3]
          ? `<div class="o off"><span><b>${x[1]}</b><span class="mut sm">${x[2]}</span></span></div>`
          : `<label class="o" for="fx-${x[0]}"><input type="radio" name="fx" id="fx-${x[0]}" value="${x[0]}" ${x[0] == fix ? 'checked' : ''}><span><b>${x[1]}</b><span class="mut sm">${x[2]}</span></span></label>`,
      )
      .join('');
    plan = { B: q.B, P: q.P, g: q.g / 100, d: q.d / 100, n: q.n, A: res.ok ? q.M : res.save };
    if (fix == 'wait') {
      plan.A = q.M;
      plan.n = res.wait;
    }
    if (fix == 'early') {
      plan.n = res.early;
    }
    if (fix == 'cheap') {
      plan.A = q.M;
      plan.P = Math.floor(res.cheap / 100) * 100;
    }
    $('start').textContent = `START AT ${rs(plan.A)} A MONTH`;
    $('cr').textContent = '› ' + q.item;
    $('av').textContent = who;
    vals = {};
    view();
  }

  function view() {
    const pl = sc == 'plan';
    $('chips').innerHTML = ['plan', ...Object.keys(SC)]
      .map(
        (k) =>
          `<button data-s="${k}" aria-pressed="${k == sc}">${k == 'plan' ? 'Your plan' : SC[k][0]}</button>`,
      )
      .join('');
    $('tp').setAttribute('aria-pressed', pl);
    $('tw').setAttribute('aria-pressed', !pl);
    $('form').hidden = !pl;
    $('wi').hidden = pl;
    $('ctl').hidden = pl;
    $('h1').textContent = `${q.item[0].toUpperCase() + q.item.slice(1)} in ${plan.n} months`;
    if (pl) {
      const T = plan.P * (1 + plan.g) ** (plan.n / 12);
      $('tag').innerHTML = ['Debt fund', 'No equity', `${rs(plan.A)} a month`]
        .map((x) => `<span>${x}</span>`)
        .join('');
      $('vf').textContent = res.ok ? 'On track' : rs(res.gap) + ' short';
      $('vf').style.color = res.ok ? 'var(--gt)' : 'var(--red)';
      $('vp').textContent = res.ok
        ? `Plan for ${rs(T)}, not ${rs(plan.P)}`
        : `at ${rs(q.M)} a month. Plan for ${rs(res.T)}, not ${rs(q.P)}`;
      mixBox({ eq: 0, debt: E.share(plan.n), sav: 1 - E.share(plan.n) }, null);
      const base = (k) => plan.P * (1 + plan.g) ** (k / 12),
        bad = !res.ok && fix == 'save';
      draw({
        end: plan.n,
        price: base,
        main: E.series(plan.B, plan.A, plan.n, plan.d).map((y, k) => [k, y]),
        red: bad ? E.series(q.B, q.M, q.n, plan.d).map((y, k) => [k, y]) : null,
        redT: `If you stay at ${rs(q.M)}`,
      });
      return;
    }
    const c = ctl(),
      v = (vals[sc] ??= { t: c[0], x: c[1], split: sc == 'rally' });
    $('ctl').innerHTML =
      `<label for="cx"><span>${c[5]}<b id="cxv">${fmtv(v.x, c[6])}</b></span><input type="range" id="cx" min="${c[2]}" max="${c[3]}" step="${c[4]}" value="${v.x}"></label><label for="ct"><span>When<b id="ctv">Month ${v.t}</b></span><input type="range" id="ct" min="1" max="${plan.n - 1}" value="${v.t}"></label>` +
      (sc == 'dip' || sc == 'rally'
        ? `<label class="ck" for="cs"><input type="checkbox" id="cs" ${v.split ? 'checked' : ''}>You’d already copied a friend’s 50/50 equity split</label>`
        : '');
    $('cx').oninput = (e) => {
      v.x = +e.target.value;
      $('cxv').textContent = fmtv(v.x, c[6]);
      go();
    };
    $('ct').oninput = (e) => {
      v.t = +e.target.value;
      $('ctv').textContent = 'Month ' + v.t;
      go();
    };
    if ($('cs'))
      $('cs').onchange = (e) => {
        v.split = e.target.checked;
        go();
      };
    go();
  }

  function words(v) {
    const it = q.item,
      x = v.x,
      big = Math.abs(o.need - o.A) > 100,
      sh = rs(Math.max(0, o.short));
    const quiet = ['Nothing to do', 'Kuch karne ki zaroorat nahi'];
    switch (sc) {
      case 'price':
        return o.short <= 1 || !big
          ? [
              quiet[0],
              `The price moved, but your monthly amount barely changes. Carry on.`,
              quiet[1],
              `Price thoda badla hai, par aapki monthly saving lagbhag same hai. Chalte raho.`,
            ]
          : [
              `Your ${it} got more expensive`,
              `It went up ${x}%. You now need ${rs(o.T)}, and you’re heading for ${sh} less than that. We’d keep it out of equity. If the market fell now, you’d struggle to make it back.`,
              `Aapka ${it} mehenga ho gaya`,
              `Price ${x}% badh gaya. Ab ${rs(o.T)} chahiye, aur aap ${sh} peeche ho. Equity mat try karo: abhi gira toh recover karna mushkil hoga.`,
            ];
      case 'dip':
        return v.split
          ? [
              `Your ${it} money took a hit`,
              `Equity fell ${x}%. You have ${rs(o.b)} left. Moving to safety stops it getting worse, but you’d need to save more.`,
              `Aapke ${it} ke paise gire hain`,
              `Equity ${x}% gira. Ab ${rs(o.b)} bache hain. Safe jagah le jaane se aur nuksaan rukega, par saving badhani padegi.`,
            ]
          : [
              `Markets fell ${x}%. Your plan is fine.`,
              `None of your ${it} money is in stocks. You can ignore the news today.`,
              `Market ${x}% gira. Aapka plan theek hai.`,
              `Aapke ${it} ka paisa stocks mein nahi hai. Aaj ki news ignore karo.`,
            ];
      case 'rally':
        return v.split
          ? [
              'Lock in your market gain?',
              `Equity is up ${x}% and you have ${rs(o.b)}. You can move it to safety now and still buy on time. You’d miss any further gains.`,
              'Market ka profit lock karein?',
              `Equity ${x}% upar hai aur aapke paas ${rs(o.b)} hain. Profit lekar tension khatam. Par aage ka fayda chhodna padega.`,
            ]
          : [
              'Nothing to do',
              `Markets are up ${x}%. Your money isn’t in equity, and you’re still on time.`,
              quiet[1],
              `Market ${x}% upar hai, par aapke plan ko uski zaroorat hi nahi thi. Aap time par ho.`,
            ];
      case 'tip':
        return [
          `Your friend’s tip, on your money`,
          `You have ${rs(o.b)}. If it all went into equity, this is what you’d have to save each month afterwards. Your friend may be right, but your current plan doesn’t need the extra risk.`,
          `Dost ki tip, aapke paison par`,
          `Aapke paas ${rs(o.b)} hain. Sab equity mein daala toh har mahine itna bachana padega. Dost sahi ho sakta hai, par aapke plan ko itne risk ki zaroorat nahi.`,
        ];
      case 'job':
        return [
          `Pause. You can still get there.`,
          `Stop saving for ${x} month${x > 1 ? 's' : ''} and cover your own expenses first. When your salary restarts, you’d be ${sh} short, and you can still fix that.`,
          `Ruk jao. Goal ab bhi possible hai.`,
          `${x} mahine saving band karo, pehle khud ko sambhalo. Salary wapas aane par ${sh} kam padenge, aur woh theek ho sakta hai.`,
        ];
      case 'take':
        return x <= 0
          ? [quiet[0], 'You haven’t taken anything out.', quiet[1], 'Aapne kuch nikala nahi hai.']
          : [
              `Taking out ${rs(x)} has a cost`,
              `It’s your money, so go ahead if you need it. You’d finish ${sh} short unless something changes.`,
              `${rs(x)} nikaalne ka asar`,
              `Paisa aapka hai, zaroorat hai toh nikaalo. Par plan nahi badla toh ${sh} kam padenge.`,
            ];
      case 'live':
        return !big
          ? [
              quiet[0],
              'That’s close enough to your plan. Carry on.',
              quiet[1],
              'Yeh plan ke kaafi kareeb hai. Chalte raho.',
            ]
          : [
              `Saving less? Give it more time.`,
              `At ${rs(x)} a month you’d be ${sh} short. Don’t chase that gap with equity. Waiting is safer.`,
              `Kam bacha pa rahe ho? Thoda time do.`,
              `${rs(x)} mahine se ${sh} kam padenge. Equity se gap bharne ki koshish mat karo. Rukna zyada safe hai.`,
            ];
      case 'rate':
        return !big
          ? [
              quiet[0],
              `The RBI cut rates. For you that’s about ${rs(Math.max(0, o.need - o.A))} a month. We’ll look at it in your next review.`,
              quiet[1],
              `RBI ki news badi hai, par aapko sirf ${rs(Math.max(0, o.need - o.A))} mahine ka farak hai. Agle review mein dekhenge.`,
            ]
          : [
              `Your debt fund is earning less`,
              `Rates have been cut, so you’d be ${sh} short.`,
              `Rate cut ka asar dikh raha hai`,
              `Debt fund kam kama raha hai, isliye ${sh} kam padenge.`,
            ];
      case 'raise':
        return [
          `Nice. Want your ${it} sooner?`,
          o.early
            ? `Put in ${rs(x)} more a month and you could buy it in month ${o.early}. Or keep the raise. You’re on track either way.`
            : `You’re on track already. The extra can stay as a cushion.`,
          `Badhiya! ${it} jaldi chahiye?`,
          o.early
            ? `${rs(x)} zyada daalo toh month ${o.early} mein le sakte ho. Ya raise apne paas rakho. Dono theek hain.`
            : `Aap already on track ho. Extra paisa safety dega.`,
        ];
    }
  }

  const MC = { eq: '#5367ff', debt: '#04b488', sav: '#8fd8f0' },
    MN = { eq: 'Equity', debt: 'Debt fund', sav: 'Savings account' };
  const ks = (m) => Object.keys(MC).filter((k) => m[k] > 0.004),
    mixT = (m) =>
      ks(m)
        .map((k) => pc(m[k]) + ' ' + MN[k].toLowerCase())
        .join(', ');
  const bar = (m) =>
    `<div class="mix">${ks(m)
      .map((k) => `<i style="width:${m[k] * 100}%;background:${MC[k]}"></i>`)
      .join('')}</div>`;
  function mixBox(a, b) {
    const m = b || a;
    $('mix').innerHTML = ['debt', 'sav', 'eq']
      .map(
        (k) =>
          `<div><span style="flex:1">${MN[k]}${m[k] > 0.004 ? `<span class="mix"><i style="width:${m[k] * 100}%;background:${MC[k]}"></i></span>` : ''}</span><b>${pc(m[k])}</b></div>`,
      )
      .join('');
  }

  function go() {
    const v = vals[sc];
    o = E.shock(sc, plan, v);
    const w = words(v),
      h = lang == 'hi';
    $('mo').textContent = `Month ${v.t} of ${plan.n}`;
    $('sh').textContent = w[h ? 2 : 0];
    $('sp').textContent = w[h ? 3 : 1];
    const same = mixT(o.before) == mixT(o.after),
      move = o.eq ?? (same ? 0 : (o.before.debt - o.after.debt) * o.b),
      short = o.short > 1 && sc != 'tip' && sc != 'raise';
    $('tag').innerHTML = [SC[sc][0], `Month ${v.t}`, mixT(o.after)]
      .map((x) => `<span>${esc(x)}</span>`)
      .join('');
    $('vf').textContent = short ? rs(o.short) + ' short' : 'On track';
    $('vf').style.color = short ? 'var(--red)' : 'var(--gt)';
    $('vp').textContent = short ? 'if nothing changes' : `${rs(o.b)} saved so far`;
    mixBox(o.after);
    $('mv').hidden = same;
    if (!same)
      $('mv').innerHTML =
        `<div><span class="mut">Now</span><span>${mixT(o.before)}</span></div>${bar(o.before)}<div><span class="mut">After</span><span>${mixT(o.after)}</span></div>${bar(o.after)}<div><b>You move</b><b>${rs(move)}</b></div>${o.eq ? '' : '<span class="sm mut">This is the planned safety step near your date, not a reaction to the news.</span>'}`;
    $('tab').hidden = !o.table;
    if (o.table)
      $('tab').innerHTML =
        '<b>What you’d need to save monthly</b>' +
        o.table
          .map(
            (r) =>
              `<div><span class="mut">${{ now: 'Move to safety now', down: sc == 'tip' ? `All equity, falls ${pc(r[2] || 0)}` : `Stay, equity falls ${pc(r[2] || 0)}`, up: sc == 'tip' ? `All equity, rises ${pc(r[2] || 0)}` : `Stay, equity rises ${pc(r[2] || 0)}`, plan: 'Your current plan' }[r[0]]}</span><b>${rs(r[1])}</b></div>`,
          )
          .join('');
    const big = Math.abs(o.need - o.A) > 100,
      ops = [];
    if (sc == 'tip') {
    } else if (o.eq) {
      ops.push([
        'save',
        `Move to safety, save ${rs(o.need)} a month`,
        `Buy in month ${plan.n}, as planned.`,
        o.need,
        plan.n,
      ]);
      if (o.need > o.A && o.wait && o.wait > plan.n)
        ops.push([
          'wait',
          `Move to safety, buy in month ${o.wait}`,
          `Stay at ${rs(o.A)} a month.`,
          o.A,
          o.wait,
        ]);
    } else if (sc == 'raise') {
      if (o.early)
        ops.push(['save', `Buy in month ${o.early}`, `Save ${rs(o.newA)} a month.`, o.newA, o.early]);
    } else if (o.short > 1 && big) {
      if (sc != 'live')
        ops.push([
          'save',
          `Save ${rs(o.need)} a month`,
          `${rs(o.need - o.A)} more. Still buy in month ${plan.n}.`,
          o.need,
          plan.n,
        ]);
      if (o.wait && o.wait > plan.n)
        ops.push(['wait', `Buy in month ${o.wait}`, `Stay at ${rs(o.A)} a month.`, o.A, o.wait]);
      if (!ops.length)
        ops.push([
          'save',
          `Save ${rs(o.need)} a month`,
          `Waiting alone won’t close this gap.`,
          o.need,
          plan.n,
        ]);
    } else if (!same)
      ops.push(['safe', 'Make the planned move', `${rs(move)} goes from debt to savings.`, o.A, plan.n]);
    if (!ops.some((x) => x[0] == pick)) pick = ops[0]?.[0];
    $('act').innerHTML =
      ops
        .map(
          (x) =>
            `<label class="o" for="op-${x[0]}"><input type="radio" name="op" id="op-${x[0]}" value="${x[0]}" ${x[0] == pick ? 'checked' : ''}><span><b>${x[1]}</b><span class="mut sm">${x[2]}</span></span></label>`,
        )
        .join('') +
      (ops.length
        ? `${same ? '' : `<label class="ck sm" for="ok"><input type="checkbox" id="ok"><span>I understand that ${rs(move)} will move and returns are not guaranteed.</span></label>`}<button class="go" id="yes" ${same ? '' : 'disabled'}>${same ? 'APPROVE' : 'APPROVE AND MOVE MONEY'}</button><button class="no" id="no">Keep my current plan</button>`
        : `<button class="go" id="no">${sc == 'tip' ? 'KEEP MY PLAN' : 'OKAY'}</button>`);
    document.querySelectorAll('[name=op]').forEach(
      (r) =>
        (r.onchange = () => {
          pick = r.value;
          chart(ops);
        }),
    );
    const note = (a, b) => {
      log.unshift([`${SC[sc][0]}, month ${v.t}`, a + b]);
      log = log.slice(0, 6);
      logs();
    };
    if ($('ok')) $('ok').onchange = (e) => ($('yes').disabled = !e.target.checked);
    if ($('yes'))
      $('yes').onclick = () => {
        note('Approved: ', ops.find((z) => z[0] == pick)[1]);
        $('yes').textContent = 'APPROVED (NO REAL MONEY MOVED)';
      };
    $('no').onclick = () => {
      note('', 'Kept the plan');
      $('no').textContent = 'Plan kept';
    };
    chart(ops);
  }
  const logs = () =>
    ($('log').innerHTML = log.length
      ? log
          .map((x) => `<li><span>${esc(x[0])}</span><b style="text-align:right">${esc(x[1])}</b></li>`)
          .join('')
      : '<li class="mut">Nothing yet. No change happens without your approval.</li>');

  function chart(ops) {
    const x = ops.find((z) => z[0] == pick),
      bad = o.short > 1 && !o.eq && sc != 'tip',
      none = o.none.map((y, i) => [o.t2 + i, y]);
    const past = [
        ...o.hist.map((y, k) => [k, y]),
        ...(sc == 'take' ? [[o.t, o.b]] : []),
        ...o.lead.map((y, i) => [o.t + 1 + i, y]),
      ],
      after = x ? o.path(x[3], x[4]).map((y, i) => [o.t2 + i, y]) : bad ? [] : none;
    draw({
      end: Math.max(plan.n, x ? x[4] : 0),
      price: o.price,
      main: [...past, ...after],
      red: bad ? none : null,
      redT: 'If nothing changes',
      mark: o.t,
    });
  }
  let last;
  function draw(c) {
    last = c;
    const s = $('ch'),
      Wd = s.clientWidth,
      H = s.clientHeight,
      L = 4,
      R = 4,
      T = 24,
      Bm = 26;
    if (!Wd) return;
    const pr = [];
    for (let k = 0; k <= c.end; k++) pr.push([k, c.price(k)]);
    const all = [...pr, ...c.main, ...(c.red || [])].map((a) => a[1]),
      top = Math.max(...all) * 1.05,
      X = (k) => L + ((Wd - L - R) * k) / c.end,
      Y = (y) => T + (H - T - Bm) * (1 - y / top),
      ln = (a, col, w, d = '') =>
        `<polyline points="${a.map((p) => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ')}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" ${d}/>`;
    let g = `<line x1="0" x2="${Wd}" y1="${H - Bm}" y2="${H - Bm}" stroke="var(--line)"/>`;
    const st = c.end > 18 ? 6 : 3;
    for (let k = 0; k <= c.end; k += st)
      g += `<text x="${X(k)}" y="${H - 8}" text-anchor="${k == 0 ? 'start' : k == c.end ? 'end' : 'middle'}">${k ? 'Month ' + k : 'Now'}</text>`;
    if (c.mark)
      g += `<line x1="${X(c.mark)}" x2="${X(c.mark)}" y1="${T}" y2="${H - Bm}" stroke="var(--mut)" stroke-dasharray="3 4"/>`;
    g +=
      ln(pr, 'var(--mut)', 1.6, 'stroke-dasharray="5 5"') +
      (c.red ? ln(c.red, 'var(--red)', 2) : '') +
      ln(c.main, '#04b488', 2.6) +
      '<g id="hv"></g>';
    s.setAttribute('viewBox', `0 0 ${Wd} ${H}`);
    s.innerHTML = g;
    $('key').innerHTML =
      `<span><i style="background:#04b488"></i>Your savings</span><span><i style="background:var(--mut)"></i>Price of the ${esc(q.item)}</span>` +
      (c.red ? `<span><i style="background:var(--red)"></i>${esc(c.redT)}</span>` : '');
    s.onpointermove = (e) => {
      const k = Math.max(
          0,
          Math.min(
            c.end,
            Math.round(((e.clientX - s.getBoundingClientRect().left - L) / (Wd - L - R)) * c.end),
          ),
        ),
        m = c.main.filter((p) => p[0] == k).pop();
      if (!m) return;
      const an = k < c.end * 0.25 ? 'start' : k > c.end * 0.75 ? 'end' : 'middle';
      $('hv').innerHTML =
        `<line x1="${X(k)}" x2="${X(k)}" y1="${T - 4}" y2="${H - Bm}" stroke="var(--line)"/><circle cx="${X(k)}" cy="${Y(m[1])}" r="4.5" fill="#04b488"/><text x="${X(k)}" y="13" text-anchor="${an}">Month ${k}: ${rs(m[1])} saved, price ${rs(c.price(k))}</text>`;
    };
    s.onpointerleave = () => ($('hv').innerHTML = '');
  }

  const set = (k) => {
    sc = k;
    if (k != 'plan') lastS = k;
    pick = 'save';
    view();
  };
  $('fix').onchange = (e) => {
    fix = e.target.value;
    drawTop();
    $('fx-' + fix)?.focus();
  };
  $('chips').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) {
      set(b.dataset.s);
      $('chips')
        .querySelector('[data-s=' + sc + ']')
        .focus();
    }
  };
  $('tp').onclick = () => set('plan');
  $('tw').onclick = () => set(lastS);
  $('form').oninput = (e) => {
    if (e.target.name != 'fx' && take()) drawTop();
  };
  $('form').onsubmit = (e) => e.preventDefault();
  $('form').addEventListener('change', (e) => {
    if (e.target.name != 'fx' && take()) fill();
  });
  $('start').onclick = () => {
    log.unshift(['Plan started', `${rs(plan.A)} a month, buy in month ${plan.n}`]);
    logs();
    $('start').textContent = 'PLAN STARTED (DEMO)';
  };
  $('say').onkeydown = (e) => {
    if (e.key == 'Enter' && !e.shiftKey) {
      e.preventDefault();
      $('find').requestSubmit();
    }
  };
  $('find').onsubmit = (e) => {
    e.preventDefault();
    const r = parse($('say').value),
      N = { n: 'the date', P: 'the price', B: 'what you’ve saved', M: 'your monthly amount' },
      miss = Object.keys(N).filter((k) => !(k in r));
    if (!Object.keys(r).length) {
      $('read').textContent =
        'I couldn’t read a goal in that. Try “80,000 laptop in 18 months, 20,000 saved, 4,000 a month”.';
      return;
    }
    for (const k of ['B', 'M']) if (!(k in r)) r[k] = 0;
    q = { ...q, ...r };
    who = 'Y';
    sc = 'plan';
    fill();
    if (take()) drawTop();
    $('read').textContent = miss.length
      ? `Got it, but I couldn’t find ${miss.map((k) => N[k]).join(' or ')}. Please check the panel.`
      : 'Got it. Check the panel, and fix anything I misread.';
  };
  const load = (z, t, a) => {
    q = { ...z };
    fix = 'save';
    sc = 'plan';
    who = a;
    $('say').value = t;
    $('read').textContent = '';
    fit();
    fill();
    take();
    drawTop();
  };
  $('aarav').onclick = () => load(AARAV, TXT.a, 'A');
  $('riya').onclick = () => load(RIYA, TXT.r, 'R');
  const setL = (l) => {
    lang = l;
    $('en').setAttribute('aria-pressed', l == 'en');
    $('hi').setAttribute('aria-pressed', l == 'hi');
    if (sc != 'plan') go();
  };
  $('en').onclick = () => setL('en');
  $('hi').onclick = () => setL('hi');
  const boot = (d) => {
    d = d || {};
    $('say').value = TXT.a;
    if (d.q) {
      ({ q, fix, sc, lang, lastS, who } = d);
      log = d.log || [];
      $('say').value = d.say;
    }
    fill();
    take();
    drawTop();
    if (d.vals) {
      vals = d.vals;
      view();
    }
    setL(lang);
    logs();
  };
  const fit = () => {
    const t = $('say');
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 'px';
  };
  $('say').addEventListener('input', fit);
  new ResizeObserver(fit).observe($('find'));
  const ro = new ResizeObserver(() => {
    if (last) draw(last);
    fit();
  });
  boot();
  ro.observe($('ch'));
}
