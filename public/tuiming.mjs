import {chinaToday, safeUrl} from './logic.mjs';

const labels = {
  school: '校内推荐政策',
  college: '学院与专业细则',
  external: '外校接收与夏令营',
  reference: '往年参考与对照'
};
const fields = {
  eligibility: '申请资格',
  ranking: '成绩与排名',
  language: '外语要求',
  merit: '科研竞赛认定',
  quota: '名额与口径',
  materials: '申请材料',
  timeline: '时间节点'
};
const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
const valueOf = value => escape(value || '待核验，查原文或附件');

export function latestRounds(records) {
  const byYear = new Map();
  const sorted = records.filter(r => Number.isInteger(r.year))
    .sort((a,b) => b.year - a.year || (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  for (const record of sorted) {
    if (!byYear.has(record.year)) byYear.set(record.year, record);
  }
  return [...byYear.values()].slice(0, 2);
}

function sourceLink(record) {
  const url = safeUrl(record.url);
  return url ? `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">官方原文</a>` : '';
}

function status(record, today) {
  if (record.deadline && record.deadline < today) return '本期已结束';
  if (record.deadline && record.opensAt && record.opensAt > today) return '尚未开始';
  if (record.deadline && record.opensAt && record.opensAt <= today) return '报名期内';
  return record.state || '供准备参考';
}

function recordCard(record, today) {
  const cycle = record.year ? `${record.year} ${record.cycleLabel || '届'}` : '常设入口';
  return `<details class="topic-record">
    <summary><span>${escape(record.title)}</span><small>${escape(cycle)} · ${escape(status(record, today))}</small></summary>
    <div class="topic-detail">
      <p class="topic-meta">${escape(record.source)} · 发布 ${escape(record.publishedAt || '原文未标注')} · 收录 ${escape(record.collectedAt)}${record.scope ? ' · '+escape(record.scope) : ''} · ${sourceLink(record)}</p>
      <dl>${Object.entries(fields).map(([key, label]) => `<div><dt>${label}</dt><dd>${valueOf(record[key])}</dd></div>`).join('')}</dl>
      ${record.notes ? `<p class="topic-meta">${escape(record.notes)}</p>` : ''}
    </div>
  </details>`;
}

function comparison(records) {
  const [newer, older] = latestRounds(records);
  if (!newer || !older) return '<p class="topic-meta">已收录一轮官方资料。补齐同一单位、同一类通知后可对照。</p>';
  const heading = r => `${r.year} ${escape(r.cycleLabel || '届')} · ${sourceLink(r)}<small>发布 ${escape(r.publishedAt || '待核验')}</small>`;
  return `<p class="topic-meta">对照同一单位的最近两轮文件。高亮提示两轮摘录不同，名额口径和资格变化请核对原文。</p>
    <table class="topic-compare">
      <caption class="sr-only">最近两轮推免资料对照</caption>
      <thead><tr><th scope="col">要点</th><th scope="col">${heading(older)}</th><th scope="col">${heading(newer)}</th></tr></thead>
      <tbody>${Object.entries(fields).map(([key, label]) => `<tr${older[key] && newer[key] && older[key] !== newer[key] ? ' class="different"' : ''}><th scope="row">${label}</th><td>${valueOf(older[key])}</td><td>${valueOf(newer[key])}</td></tr>`).join('')}</tbody>
    </table>`;
}

export function mountTuiming() {
  const get = id => document.getElementById(id);
  const toggle = get('topic-toggle'), body = get('topic-body'), tabs = get('topic-tabs');
  const controls = get('topic-controls'), group = get('topic-group'), content = get('topic-content');
  let selected = 'school', records, loading = false;
  const show = () => {
    tabs.innerHTML = Object.entries(labels).map(([key, label]) =>
      `<button class="chip${selected === key ? ' on' : ''}" data-kind="${key}" aria-pressed="${selected === key}">${label}</button>`).join('');
    controls.hidden = selected !== 'reference' || !records?.length;
    if (!records) return;
    const today = chinaToday();
    if (selected === 'reference') {
      const groups = [...new Set(records.filter(r => r.year).map(r => r.group))];
      const chosen = groups.includes(group.value) ? group.value : groups[0];
      group.innerHTML = groups.map(name => `<option>${escape(name)}</option>`).join('');
      group.value = chosen;
      const matches = records.filter(r => r.group === chosen && r.year).sort((a,b) => b.year - a.year);
      content.innerHTML = '<h3 class="topic-archive-title">往年资料</h3>' + comparison(matches) + matches.map(r => recordCard(r, today)).join('');
      return;
    }
    const relevant = records.filter(r => r.kind === selected);
    const latest = [...new Set(relevant.map(r => r.group))].flatMap(name => {
      const sameGroup = relevant.filter(r => r.group === name);
      return [...latestRounds(sameGroup).slice(0,1), ...sameGroup.filter(r => !r.year)];
    });
    const intro = {
      school: '先看学校推荐程序与当届附件，再按本院细则准备材料。',
      college: '学院细则适用本单位。专业名额和特殊通道请核对附件。',
      external: '本次核对的外校项目已结束。可按历年要求准备材料，下一届报名等学校发布。'
    };
    content.innerHTML = `<p class="topic-meta">${intro[selected]}</p>` +
      (latest.map(r => recordCard(r, today)).join('') || '<p>暂无已核验资料。</p>');
  };
  async function open() {
    body.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    toggle.textContent = '收起专题';
    if (records || loading) return;
    loading = true;
    content.textContent = '正在读取推免资料…';
    try {
      const response = await fetch((window.__RADAR_STATIC__ ? './' : '/') + 'tuiming.json', {signal: AbortSignal.timeout(10000)});
      if (!response.ok) throw new Error('archive unavailable');
      const archive = await response.json();
      if (!Array.isArray(archive.records)) throw new Error('invalid archive');
      records = archive.records;
      show();
    } catch {
      content.textContent = '暂时无法读取推免资料，收起后可重新打开。';
    } finally {
      loading = false;
    }
  }
  toggle.onclick = () => {
    if (body.hidden) return open();
    body.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = '查看专题';
  };
  tabs.onclick = event => {
    const button = event.target.closest('[data-kind]');
    if (!button) return;
    selected = button.dataset.kind;
    if (selected === 'reference') group.value = '';
    show();
    tabs.querySelector(`[data-kind="${selected}"]`)?.focus();
  };
  group.onchange = show;
  return open;
}
