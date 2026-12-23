/* Acrome Üretim Planlama — tek sayfa uygulama */
(() => {
'use strict';

// ---------------------------------------------------------------- sabitler
const STAGES = { qualify:'1 · Nitelendirme', advance:'2 · İlerliyor', closing:'3 · Kapanış', won:'Kazanıldı', lost:'Kaybedildi' };
const STATUSES = { pipeline:'Fırsat', waiting:'Beklemede', production:'Üretimde', shipped:'Gönderildi', lost:'Kaybedildi', archived:'Arşiv' };
const ROLES = { pending:'Erişim kapalı', viewer:'İzleyici', sales:'Satış', production:'Üretim', orders:'Sipariş', support:'Support', purchasing:'Satın alma', stock:'Depo / Stok', muhasebe:'Muhasebe', kalite:'Kalite', personel:'Personel', dis_kalite:'Dış izleyici (kalite)', admin:'Yönetici' };
// rol ayrıntıları (Kullanıcılar sayfası)
const ROLE_INFO = { viewer:'Rapor ve kayıtları görür, değiştiremez.', sales:'Fırsat ve sipariş girer, düzenler; müşteri ekler; ödeme planı girer, tahsilatı "geldi" işaretler; kaydı Silinenler’e taşır, geri alır ya da kalıcı siler.',
  production:'Üretim alanlarını (planlanan sevk, sevk tarihi, durum, gecikme) değiştirir; sipariş aşamalarını günceller (bölüm seçildiyse yalnız o aşamaları); stok, BOM ve alım taleplerini yönetir.',
  orders:'Fırsat ve siparişlerin tümünü düzenler, müşteri ekler, ödeme planı girer; sipariş aşamalarından gönderimi günceller; alım taleplerini yönetir, tedarik planı hazırlar. Stok ve BOM’u değiştiremez.',
  support:'Support konuları ve RMA kayıtlarını düzenler: durum, sorumlu, not, kapatma, birleştirme.',
  purchasing:'Alım taleplerinin durumunu, fiyatını, tedarikçisini ve terminini yönetir; tedarikçi ve site hesabı ekler; onaylanan tedarik planından alım talebi açar.',
  stock:'Stok giriş-çıkış-sayım, BOM, PCB kartları ve motor testlerini yönetir; alım taleplerini günceller, giriş kontrolü sonucunu girer. Her ayın ilk cuması sayım e-postası alır.',
  muhasebe:'Masraf formlarının hepsini görür; onaylar, reddeder, ödendi işaretler. Faturaları girer, dekont yükler ve onaylar, tahsilatı "geldi" işaretler; aylık yoklama raporunu ve geç kalma kayıtlarını görür. Alım talebinin durumunu ve terminini değiştiremez. Tek rol buysa menüde Alımlar, Tahsilat ve Ekip görünür.',
  personel:'Yalnızca haftalık yoklamayı, daily notlarını ve kendi masraf formunu görür (atölye, stajyer vb.).',
  kalite:'Kalite menüsünü görür: kalite belgeleri ve form kayıtları, uygunsuzlukların incelenmesi ve kapatılması, kalibrasyon envanteri, tedarikçi bilgileri (onay durumu ve puan dahil), alım giriş kontrolü. Diğer sayfaları izleyici gibi görür.',
  dis_kalite:'Acrome dışından kalite yetkilisi: yalnız genel kalite dokümanlarını, boş form şablonlarını ve kendisine seçilen projenin belgeleriyle form kayıtlarını okur; hiçbir şey değiştiremez. Başka rolle birlikte verilemez.',
  admin:'Her şey + silme, ürün yönetimi, rol verme.' };
// yalnız Muhasebe (ve Personel) rolü olan: menüde Ekip + Alımlar (görme ve yorum)
const accOnly = () => !!S.profile && userRoles(S.profile).includes('muhasebe') && userRoles(S.profile).every(r => r === 'muhasebe' || r === 'personel');
const staffOnly = () => !!S.profile && userRoles(S.profile).length > 0 && userRoles(S.profile).every(r => r === 'personel');
// dış izleyici: ayrı kısa yol; loadAll çalışmaz, yalnız kys_dis_belgeler() okunur (asıl sınır veritabanında)
const extOnly = () => !!S.profile && userRoles(S.profile).includes('dis_kalite');
const userRoles = p => !p ? [] : Array.isArray(p.roles) ? p.roles : p.role === 'pending' ? [] : p.role === 'support' ? ['orders','support'] : [p.role];
// Rol önizleme (yalnız yönetici, geliştirme kontrolü için): arayüzü seçilen rollerle gösterir; veri ve yazma yetkisi yöneticininkidir.
const PV_KEY = 'rolePreview';
const getPreview = () => { try { return JSON.parse(localStorage.getItem(PV_KEY) || 'null'); } catch { return null; } };
const realAdmin = () => userRoles(S.realProfile || S.profile).includes('admin');
const roleLabel = p => userRoles(p).length ? userRoles(p).map(r => ROLES[r] || r).join(' + ') : ROLES.pending;
const CATS = { sistem:'Deney setleri', kontrolcu:'Kontrolcüler', smd:'SMD', diger:'Diğer' };
const CURRENCIES = ['USD','EUR','GBP','TRY'];
const MONTHS = ['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'];
const RE_ORDER = /^ACRPO-I?[0-9]{1,4}(-(SP|P)[0-9]{1,2})?$/;
const RE_OPP = /^PROS-[0-9]{2}(-[0-9]{1,3}){1,2}$/;
const MIN_DATE = '2020-01-01', MAX_DATE = '2035-12-31';
// Sevk tarihi bilinmiyorsa: sevk ayı (ayın 15'i) → istenen sevk → sipariş tarihi
const shipDate = d => d.ship_date || (d.ship_month ? d.ship_month + '-15' : null) || d.requested_ship_date || d.order_date || null;
const shipBasis = d => d.ship_date ? 'day' : d.ship_month ? 'month' : 'est';
const fmtM = m => m ? ['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'][+m.slice(5,7)-1] + ' ' + m.slice(0,4) : '—';
const fmtShip = d => d.ship_date ? fmtD(d.ship_date) : d.ship_month ? fmtM(d.ship_month) + ' <span class="sub">(ay)</span>' : '—';

// ---------------------------------------------------------------- tema
const THEMES = { system:'Sistem', light:'Açık', dark:'Koyu' };
function getTheme(){ try { return localStorage.getItem('theme') || 'system'; } catch { return 'system'; } }
function setTheme(t){
  if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  try { localStorage.setItem('theme', t); } catch {}
  qa('.theme button').forEach(b => b.setAttribute('aria-pressed', b.dataset.th === t));
}
const themeSwitch = () => `<div class="theme" role="group" aria-label="Görünüm">${Object.entries(THEMES).map(([k,v]) => `<button type="button" data-th="${k}" aria-pressed="${getTheme()===k}">${v}</button>`).join('')}</div>`;
document.addEventListener('click', e => { const b = e.target.closest('.theme button'); if (b) setTheme(b.dataset.th); });
setTheme(getTheme());
// yoğunluk: Rahat / Kompakt (kompakt: sıkı satırlar, ikincil ayrıntılar gizli, gerekli bilgi kalır)

// ---------------------------------------------------------------- durum
const S = { session:null, profile:null, deals:[], customers:[], products:[], countries:[], issues:[], loaded:false };
const sb = window.MOCK_DB || window.supabase.createClient(APP_CONFIG.supabaseUrl, APP_CONFIG.supabaseKey);
const $app = document.getElementById('app');

// ---------------------------------------------------------------- yardımcılar
const normUrl = u => { u = String(u || '').trim(); return !u ? null : /^https?:\/\//i.test(u) ? u : /^[\w.-]+\.[a-z]{2,}([\/?#].*)?$/i.test(u) ? 'https://' + u : u; };
// Supabase en fazla 1000 satır döndürür; hepsini sayfa sayfa al
async function fetchAll(mk){ const out = []; for (let k = 0; ; k += 1000) { const { data, error } = await mk().range(k, k + 999); if (error) return { data:out, error }; out.push(...(data || [])); if (!data || data.length !== 1000) return { data:out, error:null }; } }
// Gmail bağlantıları: senkron tek bir kutudan okunur; o kutunun mesaj numarası başka hesaplarda açılmaz.
// Kutu sahibine doğrudan bağlantı, diğerlerine kendi Gmail'inde konu + tarih aramasıyla bulma bağlantısı (support@ grubuna gelen kopyalar).
const gmailOwner = u => { const m = /[?&]authuser=([^#&]+)/.exec(String(u || '')); return m ? decodeURIComponent(m[1]).toLowerCase() : ''; };
const gmailDay = (d, add) => { const x = new Date(d); x.setDate(x.getDate() + add); return `${x.getFullYear()}/${x.getMonth() + 1}/${x.getDate()}`; };
const gmailSubj = t => String(t || '').replace(/^\s*((re|fw|fwd|ynt|ilt|yan|wg|aw|tr)\s*:\s*)+/i, '').replace(/["()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
const gmailFind = (subject, at) => 'https://mail.google.com/mail/u/0/#search/' + encodeURIComponent([gmailSubj(subject) && `subject:"${gmailSubj(subject)}"`, at && `after:${gmailDay(at, -1)} before:${gmailDay(at, 2)}`].filter(Boolean).join(' '));
const gmailLink = (url, subject, at) => url && gmailOwner(url) && gmailOwner(url) === String(S.profile.email || '').toLowerCase()
  ? `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener">aç ↗</a>`
  : `<a href="${esc(gmailFind(subject, at))}" target="_blank" rel="noopener" title="Kendi Gmail kutunda konu ve tarihe göre arar (support@ grubuna gelen mailler). Mailin tamamı burada da okunabilir.">Gmail'imde bul ↗</a>`;
const safeUrl = u => /^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '#';
// CSV hücresi Excel'de formül olarak çalışmasın (=, +, -, @ ile başlayan metin)
const csvSafe = v => { v = v == null ? '' : String(v); return /^[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v) ? "'" + v : v; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ymd = x => `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
const today = () => ymd(new Date());
const localYmd = ts => ymd(new Date(ts));
const fmtUSD = n => n == null ? '—' : '$' + Math.round(n).toLocaleString('tr-TR');
const fmtK = n => n == null ? '—' : (Math.abs(n) >= 1e6 ? '$' + (n/1e6).toLocaleString('tr-TR',{maximumFractionDigits:2}) + ' milyon' : Math.abs(n) >= 1e3 ? '$' + Math.round(n/1e3).toLocaleString('tr-TR') + ' bin' : '$' + Math.round(n));
const fmtD = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('tr-TR',{day:'2-digit',month:'short',year:'numeric'}) : '—';
const fmtN = n => (+n).toLocaleString('tr-TR',{maximumFractionDigits:1});
const days = (a,b) => Math.round((new Date(b+'T00:00:00') - new Date(a+'T00:00:00'))/864e5);
const addDays = (d,n) => { const x = new Date(d+'T00:00:00'); x.setDate(x.getDate()+n); return ymd(x); };
const yearOf = d => d ? +d.slice(0,4) : null;
const can = (...roles) => !!S.profile && userRoles(S.profile).some(r => roles.includes(r));
// tahsilat (ödeme planı, ödemeler, tahsilat sayfaları ve raporu): yalnız Satış, Muhasebe, Yönetici; Sipariş rolü dahil değil
const canPay = () => can('sales', 'muhasebe', 'admin');
// ödeme planını sipariş formunda girmek / okumak: Sipariş rolü de yapar ama tahsilatı (alınan / kalan, rapor, işaretleme) görmez
const canPayPlan = () => can('sales', 'orders', 'admin');
const pill = st => `<span class="pill st-${st}">${STATUSES[st]||st}</span>`;
const prodName = c => (S.products.find(p => p.code === c) || {}).name || c;
const ctryName = c => (S.countries.find(x => x.code === c) || {}).name || c || '—';
const custName = d => d.customer_name || (S.customers.find(c => c.id === d.customer_id)||{}).name || '—';
const refNo = d => d.order_no || d.opp_no || '—';
function toast(msg, bad){ const t = document.getElementById('toast'); t.textContent = msg; t.className = 'show' + (bad?' bad':''); clearTimeout(t._h); t._h = setTimeout(()=> t.className='', 3500); }
function q(sel, root=document){ return root.querySelector(sel); }
function qa(sel, root=document){ return [...root.querySelectorAll(sel)]; }
function dbErr(e){
  const m = e?.message || String(e);
  if (/deals_order_no_uq/.test(m)) return 'Bu sipariş numarası zaten kayıtlı (Silinenler\'deki bir kayıtta olabilir; önce geri al ya da kalıcı sil).';
  if (/deals_opp_no_uq/.test(m)) return 'Bu PROS numarası zaten kayıtlı (Silinenler\'deki bir kayıtta olabilir; önce geri al ya da kalıcı sil).';
  if (/customers_name_uq/.test(m)) return 'Bu müşteri zaten kayıtlı.';
  if (/row-level security|permission/.test(m)) return 'Bu işlem için yetkiniz yok.';
  if (/expense_items_receipt_uq/.test(m)) return 'Bu fiş başka bir masraf kaleminde kullanılmış.';
  if (/profiles_dis_tek_rol/.test(m)) return 'Dış izleyici rolü başka rolle birlikte verilemez.';
  if (/currency_ok/.test(m)) return 'Geçersiz para birimi.';
  if (/stage_status_ok/.test(m)) return 'Aşama ile durum uyumsuz (sipariş = Kazanıldı, kayıp = Kaybedildi olmalı).';
  return m;
}

// ---------------------------------------------------------------- veri
async function loadAll(){
  S.planRows = null;
  // hepsi aynı anda başlar: hiçbiri diğerinin sonucunu kullanmaz (yalnız S.profile gerekir)
  await Promise.all([loadCore(), loadPayments(), loadSupport(), loadRma(), loadPrefs().catch(() => { S.prefs = {}; }),
    loadStock(true), loadPurCount(), loadStages(), loadExpPending(), loadPlanCount().catch(() => {}), loadAttToday().catch(() => {}), loadQToday().catch(() => {}), loadInterns().catch(() => {}), loadFeedbackUrl().catch(() => {})]);
  if (isCountDay() && can('stock')) sb.rpc('stock_count_notify_me').then(r => { if (r && r.data) loadSupport(); }, () => {});
}
// geri bildirim tablosunun adresi veritabanında (depo herkese açık); anahtar yoksa düğme çizilmez
async function loadFeedbackUrl(){ const { data } = await sb.from('support_settings').select('value').eq('key', 'feedback_url').maybeSingle(); S.fbUrl = data && typeof data.value === 'string' && /^https:/.test(data.value) ? data.value : ''; }
async function loadCore(){
  const [d,c,p,k,i] = await Promise.all([
    sb.from('v_deals').select('*').is('deleted_at', null).order('id').range(0, 4999),
    sb.from('customers').select('*').order('name'),
    sb.from('products').select('*').order('sort'),
    sb.from('countries').select('*').order('name'),
    sb.from('import_issues').select('*').order('id'),
  ]);
  for (const r of [d,c,p,k,i]) if (r.error) throw r.error;
  S.deals = d.data; S.customers = c.data; S.products = p.data; S.countries = k.data; S.issues = i.data; S.loaded = true;
}
async function loadPayments(){
  S.payments = canPay() ? (await fetchAll(() => sb.from('deal_payments').select('*').order('id'))).data || [] : [];
}
// aylık stok sayımı: her ayın ilk cuması
const isCountDay = (d = new Date()) => d.getDay() === 5 && d.getDate() <= 7;
const nextCountDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); for (let i = 0; i < 40; i++, d.setDate(d.getDate() + 1)) if (isCountDay(d)) return d; return null; };
const countDayTxt = () => { const d = nextCountDay(); return d ? d.toLocaleDateString('tr-TR', { day:'numeric', month:'long', weekday:'long' }) : ''; };
// kişinin stok alanı: üretim bölümü yalnız mekanik ise mekanik, yalnız elektronik ise elektronik, diğer durumlarda ikisi
// (sunucudaki stock_groups_of ile aynı kural; sayım bildirimleri de buna göre gider)
const myStkGroups = () => { const d = myDeps(), m = d.includes('mekanik'), e = d.includes('elektronik'); return m && !e ? ['m'] : e && !m ? ['e'] : ['m', 'e']; };
const countBanner = () => { if (!(isCountDay() && can('stock', 'production', 'admin'))) return ''; const g = myStkGroups();
  return `<div class="banner countday"><b>Bugün aylık stok sayımı günü.</b> Rafları sayıp girin: ${g.map(x => x === 'm' ? '<a href="#/mekanik-sayim">Mekanik sayım</a>' : '<a href="#/elektronik-sayim">Elektronik sayım</a>').join(' · ')}</div>`; };

// ---------------------------------------------------------------- oturum
// sayfa içi küçük işleyiciler (satır içi onclick yok; güvenlik başlığı CSP buna izin vermez)
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('[data-print], .stopprop'); if (!t) return;
  if (t.dataset.print) window.print(); else e.stopPropagation(); }, true);
window.addEventListener('unhandledrejection', e => e.reason && toast(dbErr(e.reason), true));
async function boot(){
  const { data } = await sb.auth.getSession();
  S.session = data.session;
  sb.auth.onAuthStateChange((ev, session) => {
    const had = !!S.session; S.session = session;
    if (ev === 'PASSWORD_RECOVERY') { location.hash = '#/sifre'; }
    if (!!session !== had) start();
  });
  start();
}
async function start(){
  if (/^#\/staj-formu/.test(location.hash)) return renderInternForm();   // giriş gerektirmez; gizli anahtarla açılır
  if (!S.session) return renderAuth();
  const { data, error } = await sb.from('profiles').select('*').eq('id', S.session.user.id).maybeSingle();
  if (error) { $app.innerHTML = `<div class="boot">Profil okunamadı: ${esc(error.message)}</div>`; return; }
  S.profile = data || { role:'pending', email:S.session.user.email }; S.realProfile = S.profile;
  { const pv = getPreview(); if (pv && Array.isArray(pv.roles) && pv.roles.length && userRoles(S.profile).includes('admin'))
      S.profile = { ...S.profile, roles:pv.roles, role:pv.roles.includes('admin') ? 'admin' : pv.roles[0], departments:pv.departments || [], _preview:true }; }
  if (extOnly()) return startExt();
  if (S.profile.role === 'pending' || !userRoles(S.profile).length) return renderPending();
  if (staffOnly()) { Object.assign(S, { deals:[], customers:[], products:[], countries:[], issues:[], items:[], boms:[], tickets:[], rmas:[] });
    try { await Promise.all([loadAttToday(), loadNotifs()]); } catch {} window.onhashchange = navRoute; return route(); }
  try { await loadAll(); } catch(e){ $app.innerHTML = `<div class="boot">Veri okunamadı: ${esc(dbErr(e))}</div>`; return; }
  wcBackground();
  window.onhashchange = navRoute; route();
}

function renderAuth(mode='in'){
  const up = mode === 'up', reset = mode === 'reset';
  $app.innerHTML = `<div class="auth"><div class="box">
    <div class="brand" style="padding:0">${logo()}<div>Acrome<small>ERP App</small></div></div>
    <h1 style="margin-top:18px">${reset?'Şifre sıfırla':up?'Hesap oluştur':'Giriş yap'}</h1>
    <p class="note">${up?'@acrome.net adresinle hesap açınca raporları ve kayıtları hemen görebilirsin. Veri girişi için yöneticiden Satış veya Üretim rolü iste.':reset?'E-posta adresine sıfırlama bağlantısı gönderilir.':'Acrome ekip hesabınla giriş yap.'}</p>
    <form id="af" novalidate>
      ${up?`<label class="f">Ad soyad<input name="name" type="text" required autocomplete="name"></label>`:''}
      <label class="f">E-posta${up?' <span class="hint">@acrome.net adresin</span>':''}<input name="email" type="email" required autocomplete="email" ${up?'placeholder="ad.soyad@acrome.net"':''}></label>
      ${reset?'':`<label class="f">Şifre${up?' <span class="hint">en az 8 karakter</span>':''}<input name="pw" type="password" required minlength="${up?8:1}" autocomplete="${up?'new-password':'current-password'}"></label>`}
      <div class="err-box" id="aerr"></div>
      <button class="btn primary" type="submit">${reset?'Bağlantı gönder':up?'Hesap oluştur':'Giriş yap'}</button>
    </form>
    ${themeSwitch()}
    <p class="note" style="margin-top:16px">${up||reset?`<button class="linkbtn" data-m="in">Girişe dön</button>`:`<button class="linkbtn" data-m="up">Hesap oluştur</button> · <button class="linkbtn" data-m="reset">Şifremi unuttum</button>`}</p>
  </div></div>`;
  qa('[data-m]').forEach(b => b.onclick = () => renderAuth(b.dataset.m));
  q('#af').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target); const err = q('#aerr'); err.textContent = '';
    const email = String(f.get('email')||'').trim(), pw = String(f.get('pw')||'');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err.textContent = 'Geçerli bir e-posta gir.'; return; }
    // @acrome.net kuralı sunucuda (enforce_acrome_domain); istisna adresleri yalnız orada bilinir
    let r;
    if (reset) { r = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); if (!r.error) { err.style.color='var(--green)'; err.textContent='Bağlantı gönderildi, e-postanı kontrol et.'; return; } }
    else if (up) {
      if (pw.length < 8) { err.textContent = 'Şifre en az 8 karakter olmalı.'; return; }
      r = await sb.auth.signUp({ email, password: pw, options:{ data:{ full_name:String(f.get('name')||'').trim() }, emailRedirectTo: location.origin + location.pathname } });
      if (!r.error && !r.data.session) { err.style.color='var(--green)'; err.textContent='Hesap oluşturuldu. E-postana gelen bağlantıyla doğrula, sonra giriş yap.'; return; }
    } else r = await sb.auth.signInWithPassword({ email, password: pw });
    if (r.error) err.textContent = /Database error saving new user|acrome\.net/.test(r.error.message) ? 'Yalnızca @acrome.net adresiyle hesap açılabilir.' : /Invalid login/.test(r.error.message) ? 'E-posta veya şifre hatalı.' : /not confirmed/.test(r.error.message) ? 'E-posta adresini henüz doğrulamadın.' : r.error.message;
  };
}
function renderPending(){
  $app.innerHTML = `<div class="auth"><div class="box"><h1>Erişimin kapalı</h1>
    <p>Hesabın (<b>${esc(S.profile.email)}</b>) şu an verilere erişemiyor. Yöneticiyle iletişime geç.</p>
    <p class="note">Rol verildikten sonra sayfayı yenile.</p>
    <p><button class="btn" id="rl">Yenile</button> <button class="btn" id="lo">Çıkış yap</button></p></div></div>`;
  q('#rl').onclick = start; q('#lo').onclick = () => sb.auth.signOut();
}
// Acrome logosu: açık ve koyu tema için iki görsel, hangisinin görüneceğini style.css seçer
const logo = () => `<img class="lg lg-l" src="logo-light.png" width="32" height="32" alt=""><img class="lg lg-d" src="logo-dark.png" width="32" height="32" alt="">`;

// ---------------------------------------------------------------- iskelet
// menü grubu ikonları (16px, çizgi)
const svgI = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  bell: svgI('<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/>'),
  chart: svgI('<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>'),
  help: svgI('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7"/><path d="M12 17h.01"/>'),
  wrench: svgI('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>'),
  cart: svgI('<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M3 4h2l2.4 11h11.2L21 8H6.2"/>'),
  box: svgI('<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>'),
  search: svgI('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
  home: svgI('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
  gear: svgI('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  report: svgI('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 17v-3M12 17v-6M16 17v-2"/>'),
  db: svgI('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'),
  shield: svgI('<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>'),
  users: svgI('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>'),
  chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
};
// sol menü küçültülebilir (yalnız geniş ekranda): tercih kişiye özel (user_prefs side_closed); küçükken ikon şeridi kalır, orta sütun genişler
const sideClosed = () => !!(S.prefs || {}).side_closed;
const navClosed = () => { try { return JSON.parse(localStorage.getItem('navClosed') || '[]'); } catch { return []; } };
// Geri düğmesi: site içinde gezildiyse bir önceki sayfaya döner (tarayıcının geri tuşuyla aynı)
let NAV_DEPTH = 0, NAV_BACK = false;
function navRoute(){ if (NAV_BACK) NAV_BACK = false; else NAV_DEPTH++; return route(); }
function goBack(){ if (NAV_DEPTH > 0) { NAV_DEPTH--; NAV_BACK = true; history.back(); } else location.hash = '#/bugun'; }
// liste satırı: ilk dolu hücre gerçek bağlantı (Ctrl/orta tık yeni sekme, klavye); satır tıklaması da çalışır
function rowNav(sel, key, base){ qa(sel).forEach(tr => { const h = '#/' + base + '/' + tr.dataset[key], td = [...tr.cells].find(c => c.textContent.trim() && !c.querySelector('a,button,input,select'));
  if (td) td.innerHTML = `<a class="rowlink" href="${h}">${td.innerHTML}</a>`;
  tr.onclick = e => { if (!e.target.closest('a,button,input,select,textarea,label') && !getSelection().toString()) location.hash = h; }; }); }
// menüde ara: yalnız menü satırlarını süzer (kayıt araması üst çubukta); sayfa değişince temizlenir
let navQ = '';
function navFilter(){
  const words = gsFold(navQ).split(/\s+/).filter(Boolean), on = words.length > 0, own = a => gsFold(a.querySelector('span:not(.count)')?.textContent || a.firstChild.textContent), all = [];
  q('.nav').classList.toggle('filt', on);
  qa('.nav a').forEach(a => { const g = a.closest('.ngroup'), hay = gsFold(g ? g.dataset.g : '') + ' ' + own(a);
    a.hidden = on && !words.every(w => hay.includes(w)); a.classList.remove('nhit'); if (!a.hidden) all.push(a); });
  qa('.ngroup').forEach(g => { g.hidden = on && ![...g.querySelectorAll('a')].some(a => !a.hidden); });
  q('#navnone').hidden = !on || all.length > 0;
  if (!on) return null;
  const hit = all[0];   // Enter'ın açacağı satır: görünen ilk satır
  hit && hit.classList.add('nhit'); return hit;
}
function navBind(focus, openMenu){
  const i = q('#navq'); if (!i) return;
  const clear = () => { navQ = i.value = ''; navFilter(); };
  i.oninput = () => { navQ = i.value; navFilter(); };
  i.onkeydown = e => {
    if (e.key === 'Escape' && navQ) { e.preventDefault(); e.stopPropagation(); clear(); }
    else if (e.key === 'Enter') { e.preventDefault(); const h = navFilter(); if (h) h.click(); }
    else if (e.key === 'ArrowDown') { const a = qa('.nav a').find(x => x.offsetParent); if (a) { e.preventDefault(); a.focus(); } } };
  q('.nav').onkeydown = e => { if (!navQ || !/^Arrow(Up|Down)$/.test(e.key)) return; const L = qa('.nav a').filter(x => x.offsetParent), n = L.indexOf(document.activeElement); if (n < 0) return;
    e.preventDefault(); const x = L[n + (e.key === 'ArrowDown' ? 1 : -1)]; x ? x.focus() : e.key === 'ArrowUp' && i.focus(); };
  q('.nav').addEventListener('click', e => { if (e.target.closest('a') && !e.ctrlKey && !e.metaKey && !e.shiftKey) clear(); });
  q('#navqb').onclick = () => { openMenu(); i.focus(); };
  q('#navgs').onclick = () => { const v = navQ, g = q('#gq'); clear(); q('#side').classList.remove('open'); q('#menu').setAttribute('aria-expanded', 'false'); g.value = v; g.focus(); g.dispatchEvent(new Event('input', { bubbles:true })); };
  if (focus) { i.focus(); i.setSelectionRange(navQ.length, navQ.length); }
  if (navQ) navFilter();
}
function shell(active, html){
  if (extOnly()) return shellExt(active, html);
  S._dirty = false;   // yeni çizilen sayfada yazılmış bir şey yok (canlı tazeleme bunu bekler)
  const cnt = st => S.deals.filter(d => d.status === st).length;
  const openIssues = S.issues.filter(i => !i.resolved).length;
  // menü: Bugün + ana başlıklar (üretim üstte, rapor en altta veriden önce)
  const ekip = ['Ekip', 'users', [
      ['calisma-plani','Haftalık yoklama', attTodayEmpty() ? 1 : '', 'hot'],
      ['daily','Daily notları'],
      ['masraf','Masraf formu'],
      ...(canAcc() ? [['masraf-liste','Masraf formları', S.expPending || '', 'hot']] : []),
      ['gec-kalma','Geç kalma / telafi'],
      ['egitim','Eğitimler'],
      ...(can('admin','muhasebe') ? [['calisma-raporu','Aylık yoklama raporu']] : []),
      ...(can('admin') ? [['calisma-kisiler','Yoklama kişileri']] : []),
    ]];
  const nav = staffOnly() ? [ekip] : accOnly() ? [
    ['Alımlar', 'cart', [['alimlar','Talepler', S.purOpen || ''], ['tedarik','Tedarik planları'], ['alim-rapor','Aylık alım raporu'], ['tedarikciler','Tedarikçiler']]],
    ['Tahsilat', 'chart', [['tahsilat','Tahsilat takibi'], ['tahsilat-rapor','Tahsilat raporu']]],
    ekip,
  ] : [
    ['Üretim', 'gear', [
      ['uretim-pano','Üretim panosu', myDeps().length ? S.deals.filter(d => d.status === 'production' && myDeps().includes((curStage(d.id) || [])[0])).length || '' : ''],
      ['kayitlar/production','Üretimdeki siparişler', cnt('production')],
      ['kayitlar/shipped','Gönderilenler', cnt('shipped')],
      ['checklist-sablon','Checklist şablonları'],
    ]],
    ['Satış', 'chart', [
      ['kayitlar/pipeline','Açık fırsatlar', cnt('pipeline')],
      ['kayitlar/waiting','Bekleyen siparişler', cnt('waiting')],
      ['kayitlar/all','Tüm kayıtlar', S.deals.length],
      ...(can('sales','orders','admin') ? [['yeni','Yeni kayıt']] : []),
      ...(canPay() ? [['tahsilat','Tahsilat takibi']] : []),
      ...(can('sales','admin') ? [['silinenler','Silinenler']] : []),
    ]],
    ['Support', 'help', [
      ['support','Konular', supOpenCount() || '', 'hot'],
      ...(canWc() ? [['web-sohbet','Web sohbetleri', WC.waiting || '', 'hot']] : []),
      ...(can('support','admin') ? [['support-yeni','Yeni konu']] : []),
      ['rma','RMA kayıtları', (S.rmas||[]).filter(rmaOpen).length || ''],
      ...(can('support','admin') ? [['rma-yeni','Yeni RMA']] : []),
    ]],
    ['Alımlar', 'cart', [
      ['alimlar','Talepler', S.purOpen || ''],
      ['alim-yeni','Yeni talep'],
      ...(canSeePlan() ? [['tedarik','Tedarik planı', S.planPending || '', 'hot']] : []),
      ['tedarikciler','Tedarikçiler'],
      ...(canPurchase() ? [['tedarikciler/hesaplar','Site hesapları', '', '', '', 'tedarikciler-hesap']] : []),
    ]],
    ['Stok', 'box', [
      ['mekanik-stok','Mekanik stok', (S.items||[]).filter(i => critical(i) && grpOfCat(i.category) === 'm').length || ''],
      ['elektronik-stok','Elektronik stok', (S.items||[]).filter(i => critical(i) && grpOfCat(i.category) === 'e').length || ''],
      ['bom','BOM listesi'],
      ...(/^bom/.test(active) ? [
        ...(S.boms||[]).filter(b => b.kind === 'product').map(b => ['bom/' + b.id, esc(b.name), '', '', 'sub', 'bom-p' + b.id]),
        ['bom/proje','Proje BOM\'ları', (S.boms||[]).filter(b => b.kind === 'project' && b.status === 'aktif').length || '', '', 'sub', 'bom-proje'],
        ...(canStock() ? [['bom-yeni','+ Yeni proje BOM\'u', '', '', 'sub']] : []),
      ] : []),
      ...(canIns() ? [['giris-kontrol','Giriş kontrolleri', (S.insPending || []).length || '']] : []),
      ...(canSartli() ? [['kalite/sartli','Şartlı kabuller']] : []),
      ['pcb','PCB kartları'],
      ['motor-test','Motor testleri'],
    ]],
    ...(canQ() ? [['Kalite', 'shield', [
      ['kalite','Kalite Panosu'],
      ['kalite/hedefler','Süreç hedefleri'],
      ['kalite/proje','Projeler'],
      ['uygunsuzluk','Uygunsuzluklar', S.ncrOpen || ''],
      ['kalibrasyon','Kalibrasyon'],
    ]]] : []),
    ekip,
    ['Rapor', 'report', [
      ['rapor','Üretim ve satış raporu'],
      ['gonderim','Aylık gönderim raporu'],
      ['rma-rapor','RMA 3 aylık rapor'],
      ['support-rapor','Support raporu'],
      ['alim-rapor','Aylık alım raporu'],
      ...(canPay() ? [['tahsilat-rapor','Tahsilat raporu']] : []),
      ...(can('muhasebe','admin') ? [['stajyerler','Stajyerler', S.intMiss || '', 'hot']] : []),
    ]],
    ['Veri', 'db', [
      ['kaynaklar','Kaynak tablolar'],
      ['uyarilar','Veri kontrolü', (openIssues + liveProblemCount()) || '', 'hot'],
      ['gecmis','Değişiklik geçmişi'],
      ...(can('admin') ? [['kullanicilar','Kullanıcılar']] : []),
      ...(can('admin') && !S.deals.length ? [['ice-aktar','Excel verisini içe aktar']] : []),
      ...(can('admin') ? [['stok-aktar', (S.items||[]).length ? 'Stok görsellerini yükle' : 'Stok verisini içe aktar']] : []),
    ]],
  ];
  const todayHot = staffOnly() ? 0 : todayCount();
  const home = staffOnly() ? '#/calisma-plani' : '#/bugun';
  S._navAll = nav.flatMap(([g, , items]) => items.filter(n => n[0]).map(n => ({ k:n[0], t:String(n[1]).replace(/<[^>]+>/g, ''), g })));
  const Y = yeni() ? yNav(nav, active) : null;
  const navF = (document.activeElement || {}).id === 'navq'; if (!navF) navQ = '';   // canlı tazelemede yazılan kaybolmasın
  $app.innerHTML = `<a class="skip" href="#main">İçeriğe geç</a><div class="topbar"><a class="brand homelink" href="${home}" style="padding:0" title="Ana sayfa">${logo()} Acrome</a><button class="btn sm" id="menu" aria-expanded="false">Menü</button></div>
  <div class="shell${Y ? ' ynew' : sideClosed() ? ' side-min' : ''}"><aside class="side" id="side"><button class="btn sm side-close" id="sideclose" type="button">Kapat ✕</button>
    <a class="brand homelink" href="${home}" title="Ana sayfa">${logo()}<div>Acrome<small>ERP App</small></div></a>
    ${Y ? Y.rail + yAcc() : `<button type="button" class="iconbtn sidetog" id="sidetog" aria-controls="side" aria-expanded="${!sideClosed()}" aria-label="Menüyü ${sideClosed() ? 'aç' : 'küçült'}" title="Menüyü ${sideClosed() ? 'aç' : 'küçült'}">${sideClosed() ? '»' : '«'}</button>
    ${staffOnly() ? '' : `<div class="navq">${ICON.search}<input id="navq" type="search" value="${esc(navQ)}" placeholder="Menüde ara…" aria-label="Menüde ara" autocomplete="off"></div><button type="button" class="iconbtn navqb" id="navqb" aria-label="Menüde ara" title="Menüde ara">${ICON.search}</button>
    <div class="navnone" id="navnone" role="status" hidden>Menüde bulunamadı. <button type="button" class="linkbtn" id="navgs">Kayıtlarda ara</button></div>`}
    <nav class="nav">${staffOnly() ? '' : `<a href="#/bugun" class="ntop ${active==='bugun'?'on':''}" title="Bugün">${ICON.home}<span>Bugün</span><span class="count${todayHot?' hot':''}">${todayHot||''}</span></a>`}${nav.map(([g, ic, items]) => { const cur = items.some(n => (n[5] || n[0]) === active), closed = !cur && (navClosed().includes(g) || matchMedia('(max-width:820px)').matches), hot = items.reduce((a, n) => a + (n[3] === 'hot' ? (+n[2] || 0) : 0), 0);
      return `<div class="ngroup${cur ? ' cur' : ''}${closed ? ' closed' : ''}" data-g="${g}"><button class="nhead" type="button" aria-expanded="${!closed}" title="${g}">${ICON[ic]||''}<span>${g}</span>${closed && hot ? `<span class="gcount">${hot}</span>` : ''}${ICON.chev}</button><div class="nitems">${items.map(n => n[0] ? `<a href="#/${n[0]}" class="${active===(n[5]||n[0])?'on':''}${n[4]==='sub'?' sub2':''}">${n[1]}<span class="count${n[3]==='hot'&&n[2]?' hot':''}">${n[2]||''}</span></a>` : `<span class="nsoon">${n[1]}</span>`).join('')}</div></div>`; }).join('')}</nav>
    <div class="me"><b>${esc(S.profile.full_name || S.profile.email)}</b>${esc(roleLabel(S.profile))} · <button class="linkbtn" id="lo">Çıkış</button>${realAdmin() ? ` · <a href="#/rol-onizleme">Rol önizleme</a>` : ''}<div class="prefs">${themeSwitch()}${staffOnly() ? '' : '<button type="button" class="btn sm" data-yg="1">Yeni görünümü aç</button>'}</div></div>`}
  </aside><main class="main" id="main">${sbarHtml()}${Y ? Y.tabs : ''}${NAV_DEPTH > 0 && active !== 'bugun' && !(staffOnly() && active === 'calisma-plani') && !/^\s*<p><a href="#\/[^"]*">←/.test(html) ? '<button type="button" class="backbtn" id="gback" title="Bir önceki sayfaya dön (Alt + ←)">← Geri</button>' : ''}${S.profile._preview ? `<div class="pvbar" role="status"><span>👁 <b>Rol önizleme:</b> ${esc(roleLabel(S.profile))}${myDeps().length ? ' · bölüm: ' + esc(myDeps().map(stgName).join(', ')) : ''}. Yalnız arayüz değişir; veri ve kayıtlar yönetici yetkinle yapılır.</span><span><a href="#/rol-onizleme">Değiştir</a> · <button class="linkbtn" id="pvexit">Önizlemeden çık</button></span></div>` : ''}${html}</main>${feedBox()}</div>`;
  q('#lo').onclick = () => sb.auth.signOut();
  q('#gback') && (q('#gback').onclick = goBack);
  q('#pvexit') && (q('#pvexit').onclick = () => { try { localStorage.removeItem(PV_KEY); } catch {} location.hash = '#/kullanicilar'; location.reload(); });
  { const n = q('.y-tabs nav'), o = n && q('a.on', n); if (o && n.scrollWidth > n.clientWidth) n.scrollLeft = o.offsetLeft - n.offsetLeft - (n.clientWidth - o.offsetWidth) / 2; }   // telefonda seçili sekme görünür kalsın
  const sh = q('.shell'), st = q('#sidetog');
  const sideSet = c => { if (!st) return; sh.classList.toggle('side-min', c); st.setAttribute('aria-expanded', String(!c)); st.title = 'Menüyü ' + (c ? 'aç' : 'küçült'); st.setAttribute('aria-label', st.title); st.textContent = c ? '»' : '«'; savePref('side_closed', c); };
  if (st) st.onclick = () => sideSet(!sh.classList.contains('side-min'));
  navBind(navF, () => sideSet(false));
  qa('.nhead').forEach(h => h.onclick = () => { if (navQ) return; const g = h.parentNode, k = g.dataset.g, set = new Set(navClosed());
    if (sh.classList.contains('side-min') && matchMedia('(min-width:821px)').matches) { sideSet(false); if (!g.classList.contains('closed')) return; }   // ikon şeridinde grup ikonu menüyü açar
    g.classList.toggle('closed'); const c = g.classList.contains('closed'); h.setAttribute('aria-expanded', !c); c ? set.add(k) : set.delete(k);
    try { localStorage.setItem('navClosed', JSON.stringify([...set])); } catch {} });
  q('#menu').setAttribute('aria-controls', 'side');
  q('#menu').onclick = e => { const s = q('#side'); s.classList.toggle('open'); const o = s.classList.contains('open'); e.target.setAttribute('aria-expanded', o); o && q('#sideclose').focus(); };
  q('.skip').onclick = e => { e.preventDefault(); const m = q('#main'); m.tabIndex = -1; m.focus(); };
  qa('#side a').forEach(a => a.onclick = () => { q('#side').classList.remove('open'); q('#menu').setAttribute('aria-expanded', 'false'); });
  q('#sideclose').onclick = () => { q('#side').classList.remove('open'); q('#menu').setAttribute('aria-expanded', 'false'); q('#menu').focus(); };
  sbarBind();
  bindFeed();
  fillFeed();
  liveInit();   // sürüm denetimi + veri tazeleme: ekran genişliği ve sağ panelden bağımsız, bir kez kurulur
}

// ---------------------------------------------------------------- üst bar: arama + sık kullanılanlar
// Arama yüklü veride (S) ve kalite önbelleğinde yapılır; her kişi yalnız rolünün menüsünü ve okuyabildiği kayıtları bulur.
// Sık kullanılanlar kişiye özel user_prefs 'bookmarks' anahtarında: her cihazda aynı liste.
const BM_KEY = 'bookmarks';
// ı/İ/I ve Türkçe harfler tek biçime: "pid" PID'i, "celik" çeliği bulsun
const gsFold = s => String(s ?? '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '');
const codeKey = s => gsFold(s).replace(/[\s\-_.\/#]/g, '');
const bmList = () => Array.isArray((S.prefs || {})[BM_KEY]) ? S.prefs[BM_KEY] : [];
const bmHash = () => (location.hash || '#/bugun').replace(/^#\/?$/, '#/bugun');
const bmSave = list => savePref(BM_KEY, list);
// sayfa adı: h1; kalite belgelerinde belge başlığı (açık form kaydı varsa numarasıyla)
const bmTitle = () => { const h = q('#main h1'); if (h) return h.textContent.trim(); const d = q('#main .dochead .tt'); if (!d) return '';
  const t = ((d.firstChild || {}).textContent || '').trim(), r = ((q('#kcur') || {}).textContent || '').replace(/^Açık kayıt:\s*/, '').trim(); return r ? `${r} · ${t}` : t; };
let gsQ = '', gsT;
const sbarHtml = () => { const on = bmList().some(b => b.h === bmHash());
  return `<div class="sbar noprint" role="search"><div class="gsearch"><input id="gq" type="search" value="${esc(gsQ)}" placeholder="Acrome ERP yazılımında ara: sayfa, sipariş no, müşteri, parça, form kodu…" autocomplete="off" aria-label="Ara" aria-controls="gspop" aria-expanded="false"><kbd class="gs-kbd">Ctrl K</kbd><div class="gs-pop" id="gspop" role="listbox" hidden></div></div>
    <button type="button" class="btn sm" id="gqbtn">Ara</button>${S.fbUrl ? `
    <a class="btn sm fb-link" href="${esc(safeUrl(S.fbUrl))}" target="_blank" rel="noopener" title="Hata ya da önerinizi ERP geri bildirim tablosuna yazın">Geri bildirim ↗</a>` : ''}
    <button type="button" class="btn sm bm-star${on ? ' on' : ''}" id="bmtog" aria-pressed="${on}" title="${on ? 'Sık kullanılanlardan çıkar' : 'Bu sayfayı sık kullanılanlara ekle'}">${on ? '★' : '☆'}</button>
    <div class="bm-wrap"><button type="button" class="btn sm" id="bmbtn" aria-expanded="false"><span class="bm-l">Sık kullanılanlar</span><span class="bm-s" aria-hidden="true">★</span> ▾</button><div class="bm-pop" id="bmpop" hidden></div></div></div>`; };

// kalite belgeleri / kayıtları, uygunsuzluk ve kalibrasyon yalnız Kalite + Yönetici için; ilk odakta okunur, 2 dk önbellek
async function gsPrime(){
  if (!canQ() || staffOnly()) return;
  if (S._gsx && Date.now() - S._gsx.at < 120e3) return S._gsx.p;
  S._gsx = { at:Date.now(), items:(S._gsx || {}).items || [] };
  return (S._gsx.p = gsPrimeLoad());
}
async function gsPrimeLoad(){
  const get = p => p.then(r => r.data || [], () => []);
  const [K, R, N, D, U] = await Promise.all([kysLoad().catch(() => null), get(sb.from('kys_records').select('id,code,kind,record_no,label,project_id').in('kind', ['doc', 'form'])),
    get(sb.from('ncr').select('id,no,title,product').order('id', { ascending:false }).limit(500)), get(sb.from('q_devices').select('id,code,name,serial_no,brand,model')), get(sb.from('checklists').select('title,serial_no').not('serial_no', 'is', null))]);
  const out = [];
  if (K) K.ITEMS.forEach(i => out.push({ t:i.title, s:[i.no || i.code, i._m && i._m.title].filter(Boolean).join(' · '), c:[i.no, i.code], h:kHref(i.code), kind:'Kalite belgesi' }));
  R.forEach(r => out.push(r.kind === 'form' ? { t:r.record_no || r.code, s:[(K && K.BY[r.code] || {}).title, r.label].filter(Boolean).join(' · '), c:[r.record_no], h:`#/kalite/i/${encodeURIComponent(r.code)}?r=${r.id}`, kind:'Form kaydı' }
    : { t:r.label || r.record_no, s:r.record_no, c:[r.record_no], h:kHref(r.code, { id:r.project_id }), kind:'Proje belgesi' }));
  // projeye özel belgeler kayıt açılmadan da numarasıyla bulunsun (numara = şablon kodu + proje kodu)
  if (K) K.P.forEach(P => Object.keys(K.PT.docs).forEach(c => { if (!kInst(K, P, c)) return; const no = c + '-' + P.code;
    out.push({ t:`${no} · ${K.BY[c].title}`, s:kPName(P), c:[no], h:kHref(c, P), kind:'Proje belgesi' }); }));
  N.forEach(n => out.push({ t:`${n.no || ''} · ${n.title || ''}`, s:n.product || '', c:[n.no], h:'#/uygunsuzluk/' + n.id, kind:'Uygunsuzluk' }));
  D.forEach(d => out.push({ t:d.name || d.code, s:[d.code, d.brand, d.model, d.serial_no].filter(Boolean).join(' · '), c:[d.code, d.serial_no], h:'#/kalibrasyon/' + d.id, kind:'Kalibrasyon' }));
  U.forEach(u => out.push({ t:u.serial_no, s:u.title, c:[u.serial_no], h:unitHref(u.serial_no), kind:'Cihaz' }));
  S._gsx.items = out;
}
function gsIndex(){
  const out = [{ t:'Sık kullanılanlar', s:'Kişisel liste', h:'#/sik-kullanilanlar', kind:'Sayfa' }];
  if (!staffOnly()) out.push({ t:'Bugün', s:'Ana sayfa', h:'#/bugun', kind:'Sayfa' });
  (S._navAll || []).forEach(n => out.push({ t:n.t, s:n.g, h:'#/' + n.k, kind:'Sayfa' }));
  bmList().forEach(b => out.push({ t:b.t, s:'Sık kullanılan', h:b.h, kind:'★' }));
  if (staffOnly()) return out;
  if (!accOnly()) (S.deals || []).forEach(d => out.push({ t:`${refNo(d)} · ${d.customer_name || ''}`, s:[STATUSES[d.status], d.description].filter(Boolean).join(' · '), c:[d.order_no, d.opp_no, d.quote_no], h:'#/kayit/' + d.id, kind:'Sipariş / fırsat' }));
  (S.purOpenList || []).forEach(p => out.push({ t:p.item_name, s:[p.project, p.requester_name].filter(Boolean).join(' · '), h:'#/alimlar/' + p.id, kind:'Talep' }));
  (S.items || []).forEach(i => out.push({ t:i.name, s:[i.code, i.mfr_no, i.location].filter(Boolean).join(' · '), c:[i.code, i.mfr_no], h:'#/stok/' + i.id, kind:'Stok' }));
  (S.boms || []).forEach(b => out.push({ t:b.name, s:[b.short_code, b.product_code].filter(Boolean).join(' · '), c:[b.short_code, b.product_code], h:'#/bom/' + b.id, kind:'BOM' }));
  (S.tickets || []).forEach(t => out.push({ t:t.subject, s:[tCode(t), t.customer_name || t.organization].filter(Boolean).join(' · '), c:['#' + t.id, t.code || ''], h:'#/support/' + t.id, kind:'Support' }));
  (S.rmas || []).forEach(r => out.push({ t:r.code || ('RMA #' + r.id), s:[r.customer_name || r.customer, r.product, r.serial_no].filter(Boolean).join(' · '), c:[r.code, r.serial_no], h:'#/rma/' + r.id, kind:'RMA' }));
  return out.concat((S._gsx || {}).items || []);
}
// puan: kod tam eşleşme > kod başı > başlık başı > kelime başı > içinde geçiyor; tüm kelimeler bulunmalı
function gsSearch(qs, max){
  const words = gsFold(qs).split(/\s+/).filter(Boolean), ck = codeKey(qs); if (!words.length) return [];
  const res = [];
  for (const x of gsIndex()) {
    const t = gsFold(x.t), hay = t + ' ' + gsFold(x.s) + ' ' + gsFold(x.kind), codes = (x.c || []).filter(Boolean).map(codeKey);
    let sc = 0;
    if (ck.length >= 2 && codes.some(c => c === ck)) sc = 1000;
    else if (ck.length >= 2 && codes.some(c => c.startsWith(ck))) sc = 600;
    else if (words.every(w => hay.includes(w)) || (ck.length >= 3 && codeKey(hay).includes(ck))) {
      sc = t.startsWith(words[0]) ? 300 : words.every(w => (' ' + t).includes(' ' + w)) ? 200 : words.every(w => t.includes(w)) ? 120 : 50;
      if (x.kind === 'Sayfa' || x.kind === '★') sc += 30;
    }
    if (sc) res.push({ ...x, sc });
  }
  const seen = new Set();
  return res.sort((a, b) => b.sc - a.sc || a.t.length - b.t.length).filter(x => !seen.has(x.h) && seen.add(x.h)).slice(0, max || 200);
}
const gsRow = (x, i, sel) => `<a href="${esc(x.h)}" class="gs-i${i === sel ? ' on' : ''}" role="option" aria-selected="${i === sel}" data-i="${i}"><span class="gs-k">${esc(x.kind)}</span><span class="gs-t">${esc(x.t)}${x.s ? `<small>${esc(x.s)}</small>` : ''}</span></a>`;
function sbarBind(){
  const inp = q('#gq'), pop = q('#gspop'); if (!inp) return;
  if (matchMedia('(max-width:600px)').matches) inp.placeholder = 'Ara: sipariş, müşteri…'; // uzun yer tutucu telefonda kırpılıyordu
  let res = [], sel = -1, total = 0;
  const open = on => { pop.hidden = !on; inp.setAttribute('aria-expanded', on); };
  const toPage = () => { const v = inp.value.trim(); if (v) { open(false); location.hash = '#/ara?q=' + encodeURIComponent(v); } };
  const draw = () => { const v = inp.value.trim();
    if (!v) { const bm = bmList(); res = bm.map(b => ({ ...b, kind:'★' })); total = res.length;
      pop.innerHTML = res.length ? `<div class="gs-h">Sık kullanılanlar</div>${res.map((x, i) => gsRow(x, i, sel)).join('')}` : '<div class="gs-none">Yazmaya başlayın: sayfa adı, sipariş no, müşteri, parça kodu, form kayıt no (FR-…)</div>';
    } else { const all = gsSearch(v); total = all.length; res = all.slice(0, 8);
      pop.innerHTML = (res.length ? res.map((x, i) => gsRow(x, i, sel)).join('') : '<div class="gs-none">Sonuç yok</div>')
        + (total ? `<button type="button" class="gs-all" id="gsall">${total > res.length ? `Tüm sonuçlar (${total}) →` : 'Sonuçlar sayfasında aç →'}</button>` : ''); }
    qa('.gs-i', pop).forEach(a => a.onmousedown = e => e.preventDefault());
    q('#gsall', pop) && (q('#gsall', pop).onmousedown = e => { e.preventDefault(); toPage(); });
    open(true); };
  inp.onfocus = () => { gsPrime().then(() => { if (document.activeElement === inp && inp.value.trim()) draw(); }); draw(); };
  inp.oninput = () => { gsQ = inp.value; sel = -1; clearTimeout(gsT); gsT = setTimeout(draw, 120); gsPrime().then(() => { if (inp.isConnected && inp.value.trim()) draw(); }); };
  inp.onblur = () => setTimeout(() => open(false), 150);
  inp.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!res.length) return; sel = e.key === 'ArrowDown' ? Math.min(sel + 1, res.length - 1) : Math.max(sel - 1, -1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter') { e.preventDefault(); const v = inp.value.trim(), x = sel >= 0 ? res[sel] : !v ? null : total === 1 || (res[0] && res[0].sc >= 1000 && !(res[1] && res[1].sc >= 1000)) ? res[0] : null;
      if (x) { open(false); gsQ = ''; location.hash = x.h; } else toPage(); }
    else if (e.key === 'Escape') { open(false); inp.blur(); } };
  pop.onclick = e => { if (e.target.closest('.gs-i')) { gsQ = ''; open(false); } };
  q('#gqbtn').onclick = () => inp.value.trim() ? toPage() : inp.focus();
  // yıldız: bu sayfayı ekle / çıkar (başlık sayfanın h1'inden)
  q('#bmtog').onclick = async () => { const h = bmHash(), list = bmList();
    if (list.some(b => b.h === h)) { await bmSave(list.filter(b => b.h !== h)); toast('Sık kullanılanlardan çıkarıldı'); }
    else { const nv = gsIndex().find(x => x.h === h), t = bmTitle() || (nv && nv.t) || h;
      await bmSave([...list, { h, t:t.slice(0, 80) }]); toast('Sık kullanılanlara eklendi'); }
    const b = q('#bmtog'), on = bmList().some(x => x.h === h); b.classList.toggle('on', on); b.textContent = on ? '★' : '☆'; b.setAttribute('aria-pressed', on); b.title = on ? 'Sık kullanılanlardan çıkar' : 'Bu sayfayı sık kullanılanlara ekle'; };
  const bp = q('#bmpop'), bb = q('#bmbtn');
  bb.onclick = () => { if (!bp.hidden) { bp.hidden = true; bb.setAttribute('aria-expanded', false); return; } const list = bmList();
    bp.innerHTML = (list.length ? list.map(b => `<a href="${esc(b.h)}">${esc(b.t)}</a>`).join('') : '<div class="gs-none">Henüz yok. Bir sayfadayken ☆ ile ekleyin.</div>') + '<a class="bm-all" href="#/sik-kullanilanlar">Listeyi düzenle →</a>';
    bp.hidden = false; bb.setAttribute('aria-expanded', true); };
  bp.onclick = e => { if (e.target.closest('a')) bp.hidden = true; };
}
document.addEventListener('click', e => { const bp = q('#bmpop'); if (bp && !bp.hidden && !e.target.closest('.bm-wrap')) { bp.hidden = true; q('#bmbtn') && q('#bmbtn').setAttribute('aria-expanded', false); } });
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K') && !document.documentElement.classList.contains('yeni') && q('#gq')) { e.preventDefault(); q('#gq').focus(); q('#gq').select(); } });

function viewSearch(){
  const v = new URLSearchParams(location.hash.split('?')[1] || '').get('q') || '';
  gsQ = '';
  const draw = () => { const R = gsSearch(v), groups = [...new Set(R.map(x => x.kind))];
    q('#gsres').innerHTML = !v ? '<p class="note">Üstteki arama kutusuna yazın.</p>' : R.length ? `<p class="small">${R.length} sonuç${R.length >= 200 ? ' (ilk 200)' : ''}</p>` + groups.map(g => `<h2>${esc(g)} <span class="tcount">${R.filter(x => x.kind === g).length}</span></h2><div class="gs-list">${R.filter(x => x.kind === g).map(x => `<a href="${esc(x.h)}"><b>${esc(x.t)}</b>${x.s ? `<span class="sub">${esc(x.s)}</span>` : ''}</a>`).join('')}</div>`).join('')
      : `<div class="empty">"${esc(v)}" için sonuç yok. Kod arıyorsanız tire ve boşluk fark etmez (FR-KY-01 = frky01).</div>`; };
  shell('ara', `<div class="pagehead"><div><h1>Arama sonuçları</h1><p class="lede">${v ? `"${esc(v)}" için en yakın sonuçlar` : ''}</p></div></div><div id="gsres"></div>`);
  if (q('#gq')) q('#gq').value = v;
  draw(); gsPrime().then(() => q('#gsres') && draw());
}
function viewBookmarks(){
  const draw = () => { const L = bmList();
    q('#bml').innerHTML = L.length ? `<div class="tablewrap"><table><thead><tr><th class="nosort">Sayfa</th><th class="nosort">Adres</th><th class="nosort"></th></tr></thead><tbody>${L.map((b, i) => `<tr style="cursor:default" data-i="${i}"><td><a href="${esc(b.h)}"><b>${esc(b.t)}</b></a></td><td class="sub mono">${esc(b.h.replace(/^#/, ''))}</td>
      <td style="white-space:nowrap"><button type="button" class="btn sm bmup" ${i ? '' : 'disabled'} title="Yukarı">↑</button> <button type="button" class="btn sm bmdn" ${i < L.length - 1 ? '' : 'disabled'} title="Aşağı">↓</button> <button type="button" class="btn sm bmren">Adını değiştir</button> <button type="button" class="btn sm bmdel">Çıkar</button></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Henüz sık kullanılan sayfa yok. İstediğiniz sayfayı açıp üst bardaki ☆ düğmesine basın.</div>';
    const at = b => +b.closest('tr').dataset.i, mv = async (i, d) => { const L2 = bmList().slice(); [L2[i], L2[i + d]] = [L2[i + d], L2[i]]; await bmSave(L2); draw(); };
    qa('.bmup').forEach(b => b.onclick = () => mv(at(b), -1)); qa('.bmdn').forEach(b => b.onclick = () => mv(at(b), 1));
    qa('.bmdel').forEach(b => b.onclick = async () => { const i = at(b); await bmSave(bmList().filter((_, j) => j !== i)); draw(); });
    qa('.bmren').forEach(b => b.onclick = async () => { const i = at(b), L2 = bmList().slice(), t = prompt('Yeni ad', L2[i].t); if (!t || !t.trim()) return; L2[i] = { ...L2[i], t:t.trim().slice(0, 80) }; await bmSave(L2); draw(); }); };
  shell('sik-kullanilanlar', `<div class="pagehead"><div><h1>Sık kullanılanlar</h1><p class="lede">Sık açtığınız sayfalar. Eklemek için sayfayı açıp üst bardaki ☆ düğmesine basın; liste hesabınıza bağlıdır, her cihazda aynı görünür.</p></div></div><div id="bml"></div>`);
  draw();
}

// ---------------------------------------------------------------- son hareketler (geniş ekranda sağ sütun)
// Son 14 günün kayıtlarından + değişiklik geçmişinden (audit_log) üretilir; olay zamanı olarak senkron işlerin dokunduğu updated_at kullanılmaz.
const FEED_MQ = '(min-width:1760px)';
// sağ panel küçültülebilir: tercih kişiye özel (user_prefs feed_closed), varsayılan açık; küçükken tazeleme sorgusu çalışmaz
const feedClosed = () => !!(S.prefs || {}).feed_closed;
const feedBox = () => staffOnly() ? '' : `<aside class="feed${feedClosed() ? ' feed-min' : ''}" id="feed" aria-label="Son hareketler"><div class="feed-h"><h2>Son hareketler</h2><button type="button" class="iconbtn" id="feedtog" aria-expanded="${!feedClosed()}" aria-controls="feedl" aria-label="Son hareketler panelini ${feedClosed() ? 'aç' : 'küçült'}" title="${feedClosed() ? 'Aç' : 'Küçült'}">${feedClosed() ? '‹' : '›'}</button></div><span class="feed-vt" aria-hidden="true">Son hareketler</span><div id="feedl"><div class="sub">Yükleniyor…</div></div></aside>`;
// orta genişlikte panel şerit olarak kalır, açılınca üstte durur; bu açılış tercih olarak saklanmaz
const FEED_NARROW = '(min-width:821px) and (max-width:1759px)';
const feedNarrow = () => matchMedia(FEED_NARROW).matches;
const feedShut = f => feedNarrow() ? !f.classList.contains('feed-ov') : f.classList.contains('feed-min');
function bindFeed(){
  const f = q('#feed'), b = q('#feedtog'); if (!f || !b) return;
  const sync = () => { const c = feedShut(f); b.setAttribute('aria-expanded', String(!c)); b.setAttribute('aria-label', 'Son hareketler panelini ' + (c ? 'aç' : 'küçült')); b.title = c ? 'Aç' : 'Küçült'; b.textContent = c ? '‹' : '›'; };
  const tog = c => { if (feedNarrow()) f.classList.toggle('feed-ov', !c); else { f.classList.toggle('feed-min', c); savePref('feed_closed', c); }
    sync(); if (!c) { if (S._feed) S._feed.at = 0; fillFeed(); } };
  f._sync = sync; sync();
  b.onclick = e => { e.stopPropagation(); tog(!feedShut(f)); };
  f.onclick = e => { if (feedShut(f) && e.target !== b) tog(false); };
}
addEventListener('click', e => { const f = q('#feed'); if (f && f.classList.contains('feed-ov') && !f.contains(e.target)) { f.classList.remove('feed-ov'); f._sync(); } });
[FEED_MQ, FEED_NARROW].forEach(m => matchMedia(m).addEventListener('change', () => { const f = q('#feed'); if (!f) return; f.classList.remove('feed-ov'); f._sync && f._sync(); fillFeed(); }));
async function feedItems(){
  await people().catch(() => {});
  const now = Date.now(), since = now - 14 * 864e5, out = [], ord = !accOnly();
  const add = (t, kind, txt, who, href) => { const ms = t ? new Date(t).getTime() : 0;
    if (ms >= since && ms <= now + 6e4) out.push({ ms, kind, txt, who, href, dOnly: String(t).length === 10 }); };
  // her tazelemede son 14 gün yeniden okunur; sayfa açıldıktan sonra gelenler de görünsün
  const sI = new Date(since).toISOString(), sD = sI.slice(0, 10), get = p => p.then(r => r.data || [], () => []);
  const [nd, sg, pay, pur, tk, rm] = await Promise.all([
    ord && get(sb.from('v_deals').select('id,order_no,opp_no,customer_name,created_at,created_by').is('deleted_at', null).gte('created_at', sI)),
    ord && get(sb.from('deal_stages').select('deal_id,stage,status,done_at,updated_by_name').eq('status', 'bitti').gte('done_at', sI)),
    canPay() && get(sb.from('deal_payments').select('deal_id,received_at,received_name').gte('received_at', sD)),
    get(sb.from('purchases').select('id,item_name,requested_at,requester_name').gte('requested_at', sD).order('requested_at', { ascending:false }).limit(40)),
    get(sb.from('support_tickets').select('id,subject,opened_at,created_at,closed_at,assignee').order('last_activity_at', { ascending:false }).limit(60)),
    get(sb.from('v_rma').select('id,code,customer_name,requested_at,received_at,shipped_back_at').order('updated_at', { ascending:false }).limit(40)),
  ]);
  const dm = new Map((S.deals || []).map(d => [d.id, d])); for (const d of nd || []) dm.set(d.id, { ...dm.get(d.id), ...d });
  const dl = id => dm.get(id);
  for (const d of nd || []) add(d.created_at, 'satis', `${d.order_no ? 'Yeni sipariş' : 'Yeni fırsat'} ${refNo(d)} · ${d.customer_name || ''}`, personName(d.created_by), '#/kayit/' + d.id);
  for (const x of sg || []) { const d = dl(x.deal_id); if (d) add(x.done_at, 'uretim', `${refNo(d)} · ${stgName(x.stage)} bitti`, x.updated_by_name, '#/kayit/' + d.id); }
  // kim neyi değiştirdi (audit_log; her kişi yalnız kaynak tablosunu okuyabildiği kayıtları görür)
  const { data:au } = await sb.from('audit_log').select('table_name,row_id,action,changed_by,changed_at,old_data,new_data').not('changed_by', 'is', null).neq('table_name', 'deal_items').order('id', { ascending:false }).limit(200);
  const edited = (o, n, skip) => Object.keys(n || {}).some(k => !skip.includes(k) && JSON.stringify((o || {})[k]) !== JSON.stringify(n[k])), seen = new Set();
  for (const a of au || []) { const T = a.table_name, at = a.changed_at, who = personName(a.changed_by), o = a.old_data || {}, n = a.new_data || {}, x = a.new_data || a.old_data || {};
    const ins = a.action === 'INSERT', upd = a.action === 'UPDATE', st = upd && o.status !== n.status && !!n.status, sf = (L, v) => L[v] || v;
    if (T === 'deals') { const d = dl(+a.row_id); if (ord && d && st && o.status) add(at, 'satis', `${refNo(d)}: ${sf(STATUSES, o.status)} → ${sf(STATUSES, n.status)}`, who, '#/kayit/' + d.id); }
    else if (T === 'purchases') { if (st) add(at, 'alim', `Talep ${x.item_name || ''}: ${sf(PUR_ST, o.status)} → ${sf(PUR_ST, n.status)}`, who, '#/alimlar/' + x.id); }
    else if (T === 'stock_items') { const h = '#/stok/' + x.id;
      if (ins) add(at, 'stok', `Yeni stok kartı: ${x.name || ''}`, who, h);
      else if (upd && o.qty !== n.qty) add(at, 'stok', `Stok ${x.name || ''}: ${o.qty ?? 0} → ${n.qty ?? 0} ${x.unit || 'adet'}`, who, h);
      else if (upd && edited(o, n, ['updated_at', 'updated_by'])) add(at, 'stok', `Stok kartı düzenlendi: ${x.name || ''}`, who, h); }
    else if (T === 'daily_notes') { if (!seen.has(a.row_id) && a.action !== 'DELETE') { seen.add(a.row_id); add(at, 'ekip', `Daily notu yazıldı (${fmtD(x.day)})`, who, '#/daily'); } }
    else if (T === 'expense_reports') { const h = '#/masraf/' + x.id;
      if (ins) add(at, 'ekip', `Masraf formu gönderildi: ${x.title || ''}`, who, h); else if (st) add(at, 'ekip', `Masraf formu ${x.title || ''}: ${sf(EXP_ST, n.status)}`, who, h); }
    else if (T === 'ncr') { const h = '#/uygunsuzluk/' + x.id;
      if (ins) add(at, 'kalite', `Yeni uygunsuzluk ${x.no || ''}: ${x.title || ''}`, who, h); else if (st) add(at, 'kalite', `Uygunsuzluk ${x.no || ''}: ${sf(NCR_ST, n.status)}`, who, h); }
    else if (T === 'q_devices') { if (ins || (upd && edited(o, n, ['updated_at', 'updated_by_name']))) add(at, 'kalite', `Kalibrasyon cihazı ${ins ? 'eklendi' : 'güncellendi'}: ${x.name || x.code || ''}`, who, '#/kalibrasyon/' + x.id); }
    else if (T === 'kys_records') { if (ins || st) add(at, 'kalite', `Kalite kaydı ${ins ? 'açıldı' : 'durumu değişti'}: ${x.record_no || x.label || x.code || ''}`, who, '#/kalite'); }
  }
  for (const x of pay || []) { const d = dl(x.deal_id); if (d) add(x.received_at, 'tahsilat', `${refNo(d)} · ödeme geldi`, x.received_name, ord ? '#/kayit/' + d.id : '#/tahsilat'); }
  for (const x of pur) add(x.requested_at, 'alim', `Yeni talep: ${x.item_name || ''}`, x.requester_name, '#/alimlar/' + x.id);
  for (const t of tk) { add(t.opened_at || t.created_at, 'support', `Yeni support ${tCode(t)}: ${t.subject || ''}`, '', '#/support/' + t.id);
    add(t.closed_at, 'support', `Support kapandı ${tCode(t)}: ${t.subject || ''}`, personName(t.assignee), '#/support/' + t.id); }
  for (const r of rm) { const h = '#/rma/' + r.id;
    add(r.requested_at, 'rma', `Yeni RMA ${r.code} · ${r.customer_name || ''}`, '', h); add(r.received_at, 'rma', `${r.code} cihaz geldi`, '', h); add(r.shipped_back_at, 'rma', `${r.code} geri gönderildi`, '', h); }
  return out.sort((a, b) => b.ms - a.ms).slice(0, 30);
}
const feedDay = ms => { const d = new Date(ms), t = new Date(); t.setHours(0, 0, 0, 0); const diff = Math.round((t - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  return diff === 0 ? 'Bugün' : diff === 1 ? 'Dün' : d.toLocaleDateString('tr-TR', { day:'numeric', month:'long', weekday:'long' }); };
async function fillFeed(){
  const box = q('#feed'); if (!box || (matchMedia(FEED_MQ).matches ? feedClosed() : !box.classList.contains('feed-ov'))) return;   // küçükken sorgu çalışmaz
  feedLive();
  const draw = () => { const el = q('#feedl'); if (!el || !S._feed) return; box.hidden = !S._feed.items.length; let last = '';
    el.innerHTML = S._feed.items.map(i => { const day = feedDay(i.ms), h = day !== last ? `<div class="feed-day">${day}</div>` : ''; last = day;
      return `${h}<a class="feed-i k-${i.kind}" href="${i.href}"><span>${esc(i.txt)}</span><small>${[i.who && esc(i.who), !i.dOnly && new Date(i.ms).toLocaleTimeString('tr-TR', { hour:'2-digit', minute:'2-digit' })].filter(Boolean).join(' · ')}</small></a>`; }).join('');
    // sığmayan satırları at: sağ sütunda kaydırma olmasın
    while (el.lastElementChild && box.scrollHeight > box.clientHeight) el.lastElementChild.remove();
    if (el.lastElementChild && el.lastElementChild.classList.contains('feed-day')) el.lastElementChild.remove(); };
  draw(); document.fonts && document.fonts.ready.then(draw); // yazı tipi yüklenince satır boyu değişir
  if (S._feed && Date.now() - S._feed.at < 60e3) return;
  S._feed = { at:Date.now(), items: await feedItems().catch(() => []) }; draw();
}
// yeni hareket gelince tazele: audit_log'a eklenen satır anında (Realtime, RLS'e göre);
// kayda girmeyen senkron işleri (support) için 2 dk'da bir ve sekmeye dönünce
let feedT;
const feedKick = () => { clearTimeout(feedT); feedT = setTimeout(() => { if (S._feed) S._feed.at = 0; fillFeed(); }, 1500); };
function feedLive(){
  if (S._feedLive) return; S._feedLive = true;
  if (sb.channel) sb.channel('feed').on('postgres_changes', { event:'INSERT', schema:'public', table:'audit_log' }, feedKick).subscribe();
  setInterval(() => document.hidden || feedKick(), 120e3);
  document.addEventListener('visibilitychange', () => document.hidden || feedKick());
}

// ---------------------------------------------------------------- canlı tazeleme (Ctrl+F5 gerekmesin)
// 1) Sürüm: 5 dk'da bir ve sekmeye dönünce canlı index.html'deki ?v= okunur; yeni sürümde açık form yoksa sayfa kendisi yenilenir, varsa alttaki şerit.
// 2) Veri: başka biri audit_log'a düşen bir kayıt değiştirince (Realtime) veri arka planda yeniden yüklenir, açık sayfa yeniden çizilir;
//    kullanıcı formda yazıyorsa sayfa bozulmaz, şerit "Yenile" der. Sekme gizliyken gelen değişiklik dönüşte uygulanır.
const MY_V = ((document.querySelector('script[src*="app.js?v="]') || {}).src || '').match(/[?&]v=(\d+)/)?.[1] || '';
document.addEventListener('input', e => { const t = e.target;
  if (t.closest && t.closest('#main') && !filterEl(t)) S._dirty = true; }, true);
const filterEl = t => t.type === 'search' || !!(t.closest && (t.closest('.toolbar') || t.closest('.sbar')));   // süzgeç / arama kutusu yazılmış veri sayılmaz
const pageBusy = () => { const a = document.activeElement; return !!(S._dirty || document.querySelector('.dlg-ov,.hpeek') || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !filterEl(a))); };
function upBar(msg, act){
  let b = document.getElementById('upbar'); if (!b) { b = document.createElement('div'); b.id = 'upbar'; b.className = 'upbar noprint'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
  b.innerHTML = `<span>${msg}</span><button type="button" class="btn sm primary">Yenile</button><button type="button" class="iconbtn" aria-label="Kapat" title="Kapat">×</button>`;
  b.querySelector('.primary').onclick = () => { b.remove(); act(); }; b.querySelector('.iconbtn').onclick = () => b.remove();
}
const reloadTo = v => { try { if (sessionStorage.getItem('vReload') === v) return; sessionStorage.setItem('vReload', v); } catch {}
  location.replace(location.pathname + '?_v=' + v + location.hash); };   // farklı adres: tarayıcı önbellekteki eski index.html'i kullanmasın
async function checkVer(){
  if (!MY_V || document.hidden) return;
  const t = await fetch('index.html?_=' + Date.now(), { cache:'no-store' }).then(r => r.ok ? r.text() : '').catch(() => '');
  const v = (t.match(/app\.js\?v=(\d+)/) || [])[1];
  if (!v || v === MY_V) return;
  if (!pageBusy()) return reloadTo(v);
  upBar('Acrome ERP yazılımının yeni sürümü yayınlandı.', () => reloadTo(v));
}
let liveT, liveStale = false;
async function liveRefresh(){
  if (extOnly()) return;
  if (document.hidden) { liveStale = true; return; }
  if (pageBusy()) return upBar('Başka biri kayıtları değiştirdi; güncel veri hazır.', () => liveRefresh2());
  liveRefresh2();
}
async function liveRefresh2(){
  liveStale = false; const y = scrollY, h = location.hash;
  try { await loadAll(); } catch { return; }
  if (location.hash !== h || pageBusy()) return;   // bu arada sayfa değiştiyse ya da yazmaya başladıysa dokunma
  route(); requestAnimationFrame(() => scrollTo(0, y));
}
function liveInit(){
  if (S._liveInit) return; S._liveInit = true;
  if (sb.channel) sb.channel('live').on('postgres_changes', { event:'INSERT', schema:'public', table:'audit_log' }, ev => {
    if (((ev || {}).new || {}).changed_by === S.profile.id) return;   // kendi değişikliğimiz zaten sayfada
    clearTimeout(liveT); liveT = setTimeout(liveRefresh, 4000); }).subscribe();
  setInterval(checkVer, 300e3);
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; checkVer(); if (liveStale) liveRefresh(); });
}
let feedRz; addEventListener('resize', () => { clearTimeout(feedRz); feedRz = setTimeout(fillFeed, 200); });

function route(){
  S.planRows = null; S.dealProj = null;   // Sipariş rolünün plan önbelleği ve kalite projesi bağı her sayfa yüklemesinde yenilenir
  const [p, a] = location.hash.replace(/^#\/?/,'').split('?')[0].split('/');
  window.scrollTo(0,0); if (typeof closeAttPop === 'function') closeAttPop(); if (typeof closeBell === 'function') closeBell(); closeHat();
  if (p === 'rol-onizleme' && realAdmin()) return viewRolePreview();
  if (extOnly()) return p === 'sifre' ? viewNewPassword() : viewExt();
  if (p === 'masraf') return a ? viewExpenseDetail(+a) : viewExpense();
  if (p === 'masraf-liste') return canAcc() ? viewExpenseList() : viewExpense();
  if (p === 'ara') return viewSearch();
  if (p === 'sik-kullanilanlar') return viewBookmarks();
  if (staffOnly()) return p === 'sifre' ? viewNewPassword() : p === 'daily' ? viewDaily(a) : p === 'gec-kalma' ? viewAttLate(a) : p === 'egitim' ? viewTrainings() : p === 'bildirimler' ? viewNotifications() : viewAttendance(a);
  switch(p){
    case 'calisma-plani': case 'yoklama': return viewAttendance(a);
    case 'daily': return viewDaily(a);
    case 'daily-aktar': return viewDailyImport();
    case 'calisma-raporu': case 'yoklama-rapor': return viewAttReport();
    case 'stajyerler': return viewInterns();
    case 'calisma-kisiler': case 'yoklama-kisiler': return viewAttPeople();
    case 'gec-kalma': return viewAttLate(a);
    case 'kayitlar': return viewList(a || 'all');
    case 'gonderim': return viewShipments();
    case 'tahsilat': return canPay() ? viewCollections() : viewToday();
    case 'tahsilat-rapor': return canPay() ? viewCollReport() : viewToday();
    case 'uretim-pano': case 'pano': return viewBoard();
    case 'checklist-sablon': return a ? viewClTemplate(a === 'yeni' ? null : +a) : viewClTemplates();
    case 'checklist': return viewChecklist(+a);
    case 'cihaz': return viewUnit(a);
    case 'yeni': return can('sales','orders','admin') ? viewForm(null) : viewReport();
    case 'kayit': return viewDetail(+a);
    case 'silinenler': return can('sales','admin') ? viewTrash() : viewReport();
    case 'duzenle': return viewForm(+a);
    case 'kaynaklar': return viewSources(a || 'musteriler');
    case 'uyarilar': return viewIssues();
    case 'gecmis': return viewAudit();
    case 'kullanicilar': return can('admin') ? viewUsers() : viewReport();
    case 'sifre': return viewNewPassword();
    case 'ice-aktar': return can('admin') ? viewImport() : viewReport();
    case 'support': return a ? viewTicket(+a) : viewSupport();
    case 'support-yeni': return canSup() ? viewTicketNew() : viewSupport();
    case 'web-sohbet': return canWc() ? (a ? viewWebChat(a) : viewWebChats()) : viewSupport();
    case 'web-sohbet-kodlar': return canWc() ? viewWebChatCodes() : viewSupport();
    case 'bildirimler': return viewNotifications();
    case 'rma': return a ? viewRmaForm(+a) : viewRma();
    case 'rma-rapor': return viewRmaReport(a);
    case 'support-rapor': return viewSupportReport();
    case 'rma-yeni': { if (!canRma()) return viewRma(); const m = /^([td])(\d+)$/.exec(a||''); return viewRmaForm(null, m ? (m[1]==='t' ? { ticket_id:+m[2] } : { deal_id:+m[2] }) : {}); }
      case 'bugun': return viewToday();
    case 'stok': return a && /^\d+$/.test(a) ? viewStockItem(+a) : viewStock('m');
    case 'mekanik-stok': return viewStock('m');
    case 'elektronik-stok': return viewStock('e');
    case 'stok-yeni': return canStock() ? viewStockItem(null, a) : viewStock(a);
    case 'stok-aktar': return viewStockImport();
    case 'stok-guncelle': case 'mekanik-sayim': return viewStockUpdate('m', a);
    case 'elektronik-sayim': return viewStockUpdate('e', a);
    case 'alim-rapor': return viewPurchaseReport();
    case 'fatura': return canInv() ? viewInvoice(+a) : viewPurchaseReport();
    case 'fatura-yeni': return canInvEdit() ? viewInvoice(null) : viewPurchaseReport();
    case 'bom': return a === 'proje' ? viewBomList('proje') : a ? viewBom(+a) : viewBomList();
    case 'bom-yeni': return viewBomNew(a);
    case 'pcb': return viewPcb(a);
    case 'motor-test': return viewMotorTests();
    case 'alimlar': return a ? viewPurchase(+a) : viewPurchases();
    case 'giris-kontrol': return canIns() ? viewInsList() : viewToday();
    case 'tedarik': return a === 'yeni' ? (PS = null, viewPlanEdit(null)) : a ? viewPlan(+a) : viewPlans();
    case 'tedarik-duzenle': return viewPlanEdit(+a);
    case 'alim-yeni': { const m = /^i(\d+)$/.exec(a || ''); const it = m && (S.items||[]).find(i => i.id === +m[1]);
      return viewPurchase(null, it ? { item_id:it.id, item_name:it.name, unit:grpOfCat(it.category) === 'm' ? 'Mekanik' : 'Elektronik', supplier_id:it.supplier_id, unit_price:it.unit_price, currency:it.currency } : {}); }
    case 'tedarikciler': return viewSuppliers(a);
    case 'rapor': return viewReport();
    case 'kalite': return a === 'denetim' ? (canQ() ? viewAuditPack() : viewToday()) : a === 'hedefler' ? (canKpi() ? viewKpis() : viewToday()) : a === 'sartli' ? (canSartli() ? viewCondAccept() : viewToday()) : canQ() || (canIns() && kdOnly()) ? viewKys() : viewToday();
    case 'uygunsuzluk': return a ? viewNcr(+a) : viewNcrList();
    case 'egitim': return viewTrainings();
    case 'uygunsuzluk-yeni': return viewNcr(null, a);
    case 'kalibrasyon': return a ? viewDevice(a === 'yeni' ? null : +a) : viewDevices();
    default: return viewToday();
  }
}

// ---------------------------------------------------------------- BUGÜN (role göre)
// Her rol kendi işini görür: support → kendi konuları + RMA, üretim → sevk takvimi + ürün bizde RMA'lar,
// satış → fırsatlar + yaklaşan sevkler, yönetici → hepsi.
function todaySections(){
  const me = S.profile.id, role = S.profile.role, T = today(), in14 = addDays(T,14);
  const isAdmin = role === 'admin';
  const tk = (S.tickets || []).filter(t => t.category !== 'other');
  const mine = t => isAdmin || t.assignee === me || (t.watchers || []).includes(me);
  const prod = S.deals.filter(d => d.status === 'production' && !d.is_internal);
  const due = d => d.planned_ship_date || d.requested_ship_date;
  const R = (S.rmas || []).filter(r => !r.is_draft);
  const tRow = t => { const w = supWait(t); return { href:'#/support/' + t.id, main:`<span class="mono">${esc(tCode(t))}</span> ${esc(t.subject)}`, sub:esc(t.organization || t.customer_name || ''), meta: w ? `<span class="${w.cls}">${w.txt.replace(' · takip et','')}</span>` : `<span class="sub">${ago(t.last_activity_at)}</span>`, hot: !!w && (t.status === 'new' || t.status === 'ours') }; };
  const dRow = (d, late) => ({ href:'#/kayit/' + d.id, main:`<span class="mono">${esc(refNo(d))}</span> ${esc(custName(d))}`, sub:esc(d.description || ''), meta: due(d) ? `<span class="${late ? 'late-txt' : ''}">${late ? days(due(d), T) + ' gün gecikti' : fmtD(due(d))}</span>` : '<span class="sub">tarih yok</span>', hot: late });
  const rRow = r => ({ href:'#/rma/' + r.id, main:`<span class="mono">${esc(r.code)}</span> ${esc(r.customer || r.customer_name || '')}`, sub:[r.product ? prodName(r.product) : '', r.failed_component].filter(Boolean).map(esc).join(' · '), meta: rmaLate(r) ? '<span class="late-txt">süre aşıldı</span>' : rmaPill(r.status), hot: rmaLate(r) });
  const S_ = [];
  { const a = attTodaySection(); if (a) S_.push(a); }
  const sup = can('support','admin'), prodR = can('production','orders','stock','admin'), sales = can('sales','orders','admin'), view = userRoles(S.profile).every(r => r === 'viewer');
  if (sup) {
    const ours = tk.filter(t => mine(t) && (t.status === 'new' || t.status === 'ours')).sort((a,b) => (a.last_inbound_at||a.opened_at||'').localeCompare(b.last_inbound_at||b.opened_at||''));
    S_.push({ id:'sup', title: isAdmin ? 'Cevap bekleyen support konuları' : 'Bana atanmış, cevap bekleyen konular', link:'#/support', rows: ours.map(tRow), empty:'Cevap bekleyen konu yok.', alert:true });
    const fol = tk.filter(t => mine(t) && t.status === 'customer' && supWait(t));
    S_.push({ id:'fol', title:'Müşteride 7+ gün · takip maili atılmalı', link:'#/support', rows: fol.map(tRow), empty:'Takip bekleyen yok.' });
  }
  if (can('production','orders','purchasing','admin') && prod.length) {
    const deps = myDeps(), ks = deps.length ? deps : can('production','admin') ? STG.map(x => x[0]) : [...(can('purchasing') ? ['tedarik'] : []), ...(can('orders') ? ['gonderim'] : [])];
    const sq = prod.filter(d => ks.includes((curStage(d.id) || [])[0])).sort((a,b) => (due(a)||'9999').localeCompare(due(b)||'9999'));
    S_.push({ id:'stg', title: deps.length ? `Bölümümde sıradaki siparişler · ${deps.map(stgName).join(', ')}` : ks.length === 1 ? (ks[0] === 'tedarik' ? 'Tedarik aşamasındaki siparişler' : 'Gönderime hazır siparişler') : 'Üretim aşamaları', link:'#/uretim-pano',
      rows: sq.map(d => { const late = due(d) && due(d) < T; return { href:'#/kayit/' + d.id, main:`<span class="mono">${esc(refNo(d))}</span> ${esc(custName(d))}`, sub:esc(stgNow(d.id)) + (late ? ' · <span class="late-txt">gecikti</span>' : ''), meta:stgDots(d.id), hot: late && deps.length > 0 }; }),
      empty:'Sırada bekleyen sipariş yok.', alert: deps.length > 0 });
  }
  if (prodR || view) {
    const late = prod.filter(d => due(d) && due(d) < T).sort((a,b) => due(a).localeCompare(due(b)));
    S_.push({ id:'late', title:'Geciken siparişler', link:'#/kayitlar/production', rows: late.map(d => ({ ...dRow(d, true), act: can('sales', 'orders', 'admin', 'production') ? delayAct(d) : '' })), empty:'Geciken sipariş yok.', alert:true });
    const soon = prod.filter(d => due(d) && due(d) >= T && due(d) <= in14).sort((a,b) => due(a).localeCompare(due(b)));
    S_.push({ id:'soon', title:'14 gün içinde sevk edilecekler', link:'#/kayitlar/production', rows: soon.map(d => dRow(d, false)), empty:'Önümüzdeki 14 günde sevk yok.' });
    if (can('production','admin')) { const np = prod.filter(d => !d.planned_ship_date);
      if (np.length) S_.push({ id:'np', title:'Planlanan sevk tarihi girilmemiş', link:'#/kayitlar/production', rows: np.map(d => ({ ...dRow(d, false), meta:'<span class="amber-txt">tarih girilmeli</span>' })) }); }
  }
  if (sup || can('production')) {
    const rr = R.filter(r => rmaOpen(r) && (sup || rmaAtUs(r))).sort((a,b) => (rmaLate(b) - rmaLate(a)) || (a.requested_at||'').localeCompare(b.requested_at||''));
    S_.push({ id:'rma', title: sup ? 'Açık RMA\'lar' : 'Tamir bekleyen ürünler (RMA)', link:'#/rma', rows: rr.map(rRow), empty:'Açık RMA yok.' });
  }
  if (sales || view) {
    const pipe = S.deals.filter(d => d.status === 'pipeline');
    const po = pipe.filter(d => d.expected_po_date && d.expected_po_date <= in14).sort((a,b) => a.expected_po_date.localeCompare(b.expected_po_date));
    S_.push({ id:'pipe', title:'Sipariş beklenen fırsatlar (14 gün)', link:'#/kayitlar/pipeline', rows: po.map(d => ({ href:'#/kayit/' + d.id, main:`<span class="mono">${esc(refNo(d))}</span> ${esc(custName(d))}`, sub:`${STAGES[d.stage]||''}${d.amount_usd ? ' · ' + fmtK(+d.amount_usd) : ''}`, meta: d.expected_po_date < T ? `<span class="late-txt">${fmtD(d.expected_po_date)} geçti</span>` : fmtD(d.expected_po_date), hot: d.expected_po_date < T })), empty:'Yakında sipariş beklenen fırsat yok.' });
  }
  // alımlar ve stok
  const PO = (S.purOpenList || []);
  const buyer = can('purchasing', 'admin', 'muhasebe');
  // termini gelmiş, henüz teslim alınmamış (Sipariş verildi) malzemeler: satın almaya hepsi, diğerlerine kendi talepleri
  const lateP = PO.filter(p => p.kind === 'alim' && p.status === 'siparis_verildi' && p.expected_at && p.expected_at <= T && (buyer || p.created_by === me || p.requester === me))
    .sort((a, b) => a.expected_at.localeCompare(b.expected_at));
  if (lateP.length) S_.push({ id:'eta', title:buyer ? 'Termini geçen malzemeler' : 'Gelmesi beklenen malzemelerim', link:'#/alimlar', alert:true,
    rows: lateP.map(p => ({ href:'#/alimlar/' + p.id, main:esc(p.item_name), sub:esc([p.project, p.requester_name].filter(Boolean).join(' · ')),
      meta: p.expected_at < T ? `<span class="late-txt">${days(p.expected_at, T)} gün gecikti</span>` : '<span class="amber-txt">termin bugün</span>', hot:true })) });
  if (buyer) {
    const op = PO.filter(p => p.kind === 'alim' && PUR_WAIT.includes(p.status)).sort((a,b) => ((b.urgency === 'acil') - (a.urgency === 'acil')) || (a.requested_at||'').localeCompare(b.requested_at||''));
    S_.push({ id:'pur', title:'Açık alım talepleri', link:'#/alimlar', rows: op.map(p => ({ href:'#/alimlar/' + p.id, main:esc(p.item_name), sub:esc([p.project, p.requester_name].filter(Boolean).join(' · ')),
      meta: p.urgency === 'acil' ? '<span class="late-txt">● acil</span>' : `<span class="sub">${PUR_ST[p.status]}</span>`, hot: p.urgency === 'acil' })), empty:'Açık alım talebi yok.', max:5,
      foot: op.length ? `${op.filter(p => p.urgency === 'acil').length} acil · ${sumPur(op)}` : '' });
    const kc = PO.filter(p => p.kind === 'kontrol');
    if (kc.length) S_.push({ id:'kon', title:'Kontrol edilecek konular', link:'#/alimlar', rows: kc.map(p => ({ href:'#/alimlar/' + p.id, main:esc(p.item_name), sub:'', meta:'', hot:false })) });
  } else {
    const mineP = PO.filter(p => p.created_by === me || p.requester === me);
    S_.push({ id:'myp', title:'Açık alım taleplerim', link:'#/alimlar', rows: mineP.map(p => ({ href:'#/alimlar/' + p.id, main:esc(p.item_name), sub:esc(p.project || ''), meta:`<span class="pill pu-${p.status}">${PUR_ST[p.status]}</span>`, hot:false })), empty:'Açık alım talebiniz yok.', max:5 });
  }
  if (can('stock', 'production', 'admin')) {
    const sg = myStkGroups(), one = sg.length === 1 ? sg[0] : null;
    const out = (S.items || []).filter(i => i.qty != null && +i.qty <= 0 && (S.prodItemIds || new Set()).has(i.id) && sg.includes(grpOfCat(i.category)));
    S_.push({ max:5, foot: out.length && !one ? `${out.filter(i => grpOfCat(i.category) === 'm').length} mekanik · ${out.filter(i => grpOfCat(i.category) === 'e').length} elektronik` : '', id:'out',
      title:`Stokta biten ${one === 'm' ? 'mekanik ' : one === 'e' ? 'elektronik ' : ''}parçalar (ürünlerde kullanılan)`, link: one === 'e' ? '#/elektronik-stok' : '#/mekanik-stok', rows: out.map(i => ({ href:'#/stok/' + i.id, main:esc(i.name), sub:esc(i.supplier_text || ''), meta:'<span class="amber-txt">stok 0</span>', hot:false })), empty:'Ürünlerde kullanılan parçalarda biten yok.' });
  }
  if (canIns() && (S.insPending || []).length) S_.push({ id:'ins', title:'Giriş kontrolü bekleyen malzemeler', link:'#/giris-kontrol', alert:true,
    rows: S.insPending.map(p => ({ href:kdHref('alim=' + p.id), main:esc(p.item_name), sub:esc(supName(p.supplier_id) || p.supplier_text || ''), meta:`<span class="amber-txt">${p.qty == null ? '' : fmtQ(p.qty) + ' adet · '}kontrol bekliyor</span>`, hot:true })) });
  if (canPay()) { const od = (S.payments || []).filter(x => !x.received_at && x.due_date && x.due_date < T).map(x => ({ x, d:S.deals.find(d => d.id === x.deal_id) })).filter(o => o.d && !o.d.is_internal).sort((a, b) => a.x.due_date.localeCompare(b.x.due_date));
    S_.push({ id:'tah', title:'Vadesi geçen tahsilat', link:'#/tahsilat', alert:true, empty:'Vadesi geçen tahsilat yok.',
      rows: od.map(({ x, d }) => { const a = payAmt(x, d.amount_usd); return { href:'#/kayit/' + d.id, main:`<span class="mono">${esc(refNo(d))}</span> ${esc(custName(d))}`, sub: a != null ? fmtUSD(a) : '', meta:`<span class="late-txt">${days(x.due_date, T)} gün gecikti</span>`, hot:true }; }) }); }
  if (canAcc() && (S.expPendingList || []).length) S_.push({ id:'exp', title:'Onay bekleyen masraf formları', link:'#/masraf-liste', alert:true,
    rows: S.expPendingList.map(r => ({ href:'#/masraf/' + r.id, main:esc(r.user_name || ''), sub:esc(r.title), meta:`<span class="sub">${sumByCur(r.expense_items)}</span>`, hot:true })) });
  // kalite: Kalite/Yönetici hepsini görür; diğer roller yalnız kendine atanmış uygunsuzluğu ve ölçümünü
  const QT = S.qT;
  if (QT) { const qn = canQ();
    if (qn || QT.N.length) S_.push({ id:'qncr', title: qn ? 'Açık uygunsuzluklar' : 'Bana atanmış uygunsuzluklar', link:'#/uygunsuzluk', alert:true, empty:'Açık uygunsuzluk yok.',
      rows: QT.N.map(n => { const late = !!n.action_due && n.action_due < T; return { href:'#/uygunsuzluk/' + n.id, main:`<span class="mono">${esc(n.no || '')}</span> ${esc(n.title || '')}`, sub:esc(NCR_ST[n.status] || ''),
        meta: late ? `<span class="late-txt">faaliyet ${days(n.action_due, T)} gün gecikti</span>` : n.action_due ? `<span class="sub">termin ${fmtD(n.action_due)}</span>` : '', hot: late || (qn && n.status === 'acik') }; }) });
    if (QT.D.length) S_.push({ id:'qcal', title:'Kalibrasyonu dolan cihazlar', link:'#/kalibrasyon', alert:true,
      rows: QT.D.map(d => { const c = devCal(d); return { href:'#/kalibrasyon/' + d.id, main:esc(d.name || d.code || ''), sub:esc(d.code || ''), meta:`<span class="${c[1]}">${c[0]}${d.next_cal_date ? ' · ' + fmtD(d.next_cal_date) : ''}</span>`, hot: c[1] === 'late-txt' }; }) });
    if (QT.F.length) S_.push({ id:'qrev', title:'İncelemede bekleyen form kayıtları', link:'#/kalite', alert:true,
      rows: QT.F.map(r => ({ href:`#/kalite/i/${encodeURIComponent(r.code)}?r=${r.id}`, main:`<span class="mono">${esc(r.record_no || r.code)}</span>`, sub:esc(r.label || ''), meta:`<span class="sub">${ago(r.updated_at)}</span>`, hot:true })) });
    if (QT.K.length) S_.push({ id:'qkpi', title:'Ölçümü geciken süreç hedefleri', link:'#/kalite/hedefler', alert:true,
      rows: QT.K.map(k => ({ href:'#/kalite/hedefler', main:`<span class="mono">${esc(k.code || '')}</span> ${esc(k.indicator || '')}`, sub:'', meta:`<span class="late-txt">${days(k.next_due, T)} gün gecikti</span>`, hot:true })) });
  }
  if (isAdmin) { const n = S.issues.filter(i => !i.resolved).length + liveProblemCount();
    if (n) S_.push({ id:'data', title:'Veri kontrolü', link:'#/uyarilar', rows:[{ href:'#/uyarilar', main:`${n} kayıtta eksik veya hatalı bilgi`, sub:'', meta:'', hot:false }] }); }
  return S_;
}
const todayCount = () => { try { return todaySections().reduce((n, x) => n + (x.alert ? x.rows.filter(r => r.hot).length : 0), 0) + (S.unread ? 1 : 0); } catch { return 0; } };
// Bugün sayfası düzeni: her kullanıcı kutuları küçültebilir ve iki sütun arasında yerini değiştirebilir (user_prefs: bugun_layout)
const TL_KEY = 'bugun_layout';
const todayLayout = () => { const v = (S.prefs || {})[TL_KEY] || {}; return { cols: Array.isArray(v.cols) ? v.cols : null, min: Array.isArray(v.min) ? v.min : [] }; };
async function savePref(key, value){
  S.prefs = { ...(S.prefs || {}), [key]: value };
  const { error } = await sb.from('user_prefs').upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) toast('Düzen kaydedilemedi: ' + dbErr(error), true);
}
async function loadPrefs(){ const { data } = await sb.from('user_prefs').select('key,value'); S.prefs = Object.fromEntries((data || []).map(r => [r.key, r.value])); }
let todayEdit = false;
// geciken siparişte nedeni tek tıkla yaz; üretim rolü deals'e doğrudan yazamaz, deal_production_set kullanır
const DELAY_WHY = ['Parça bekleniyor', 'Test sürüyor', 'Müşteri talebi', 'Kapasite'];
const delayAct = d => d.delay_reason ? `<div class="sub tact-why">Gecikme nedeni: ${esc(d.delay_reason)}</div>` : `<div class="tact" data-d="${d.id}">${DELAY_WHY.map(t => `<button type="button" class="chip" data-delay="${esc(t)}">${esc(t)}</button>`).join('')}<button type="button" class="chip" data-delay="*">Diğer…</button></div>`;
async function setDelayReason(id, reason){
  const d = S.deals.find(x => x.id === id); if (!d) return;
  const { error } = can('production') && !can('sales', 'orders', 'admin')
    ? await sb.rpc('deal_production_set', { p_deal:id, p_planned_ship_date:d.planned_ship_date || null, p_ship_date:d.ship_date || null, p_status:d.status, p_delay_reason:reason })
    : await sb.from('deals').update({ delay_reason:reason }).eq('id', id);
  if (error) return toast(dbErr(error), true);
  d.delay_reason = reason; toast('Gecikme nedeni kaydedildi'); viewToday();
}
function bindDelay(){
  qa('.tact [data-delay]').forEach(b => b.onclick = async e => { e.preventDefault(); const w = b.closest('.tact'), id = +w.dataset.d; let t = b.dataset.delay;
    if (t === '*') { w.innerHTML = '<input type="text" maxlength="200" placeholder="Gecikme nedeni" aria-label="Gecikme nedeni"><button type="button" class="chip" data-ok="1">Kaydet</button>'; const i = q('input', w); i.focus();
      q('[data-ok]', w).onclick = () => i.value.trim() && setDelayReason(id, i.value.trim()); i.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); i.value.trim() && setDelayReason(id, i.value.trim()); } }; return; }
    setDelayReason(id, t); });
}
function viewToday(){
  if (yOn('bugun')) return yToday();
  const secs = todaySections(), name = (S.profile.full_name || S.profile.email || '').split(' ')[0];
  const h = new Date().getHours(), hi = h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar';
  const dstr = new Date().toLocaleDateString('tr-TR', { weekday:'long', day:'numeric', month:'long' });
  const hotOf = x => x.alert ? (x.count ?? x.rows.filter(r => r.hot).length) : 0;
  const hotN = secs.reduce((n, x) => n + hotOf(x), 0) + (S.unread || 0); // okunmamış bildirimler zilde; sayaçta da kalsın
  const L = todayLayout(), minSet = new Set(L.min);
  // en çok 8 kutu (kırmızı/gecikmiş olanlar önce), kutu başına en çok 5 satır; sığmayanlar altta bağlantı olarak kalır
  const ord = secs.filter(x => x.rows.length && !x.bottom && x.id).sort((a, b) => (hotOf(b) > 0) - (hotOf(a) > 0)), show = ord.slice(0, 8), more = ord.slice(8);
  // sütunlar: kayıtlı düzen + yeni çıkan kutular daha kısa sütuna; kayıt yoksa yüksekliğe göre dengeli dağıtım
  const est = x => minSet.has(x.id) ? 1 : 2 + Math.min(x.rows.length, Math.min(x.max || 5, 5));
  const byId = Object.fromEntries(show.map(x => [x.id, x])), cols = [[], []], used = new Set();
  if (L.cols) L.cols.slice(0, 2).forEach((c, i) => (c || []).forEach(id => { if (byId[id] && !used.has(id)) { cols[i].push(byId[id]); used.add(id); } }));
  const hgt = c => c.reduce((n, x) => n + est(x), 0);
  show.filter(x => !used.has(x.id)).forEach(x => (hgt(cols[0]) <= hgt(cols[1]) ? cols[0] : cols[1]).push(x));
  const panel = x => { const hot = hotOf(x), MAX = Math.min(x.max || 5, 5), n = x.count ?? x.rows.length, mini = minSet.has(x.id);
    return `<section class="panel tday${hot ? ' is-hot' : ''}${mini ? ' is-min' : ''}" data-sec="${x.id}" ${todayEdit ? 'draggable="true"' : ''}><header>
      ${todayEdit ? '<span class="tgrip" aria-hidden="true" title="Sürükleyip bırakın">⠿</span>' : ''}<h2>${x.title}</h2><span class="tcount${hot ? ' hot' : ''}">${n}</span>
      ${todayEdit ? `<span class="tmove"><button type="button" class="iconbtn" data-mv="up" aria-label="Yukarı taşı" title="Yukarı">↑</button><button type="button" class="iconbtn" data-mv="down" aria-label="Aşağı taşı" title="Aşağı">↓</button><button type="button" class="iconbtn" data-mv="side" aria-label="Diğer sütuna taşı" title="Diğer sütuna">⇄</button></span>`
        : `<a class="more" href="${x.link}">Tümü →</a>`}
      <button type="button" class="iconbtn tmin" aria-expanded="${!mini}" aria-label="${mini ? 'Kutuyu aç' : 'Kutuyu küçült'}" title="${mini ? 'Aç' : 'Küçült'}">${mini ? '▸' : '▾'}</button></header>
      ${mini ? '' : `${x.foot ? `<p class="tfoot-note">${x.foot}</p>` : ''}
      <ul class="tlist">${x.rows.slice(0, MAX).map(r => `<li><a href="${r.href}"><span class="tm">${r.main}${r.sub ? `<span class="sub">${r.sub}</span>` : ''}</span><span class="tmeta">${r.meta}</span></a>${r.act || ''}</li>`).join('')}</ul>${x.rows.length > MAX ? `<a class="tmore" href="${x.link}">+${x.rows.length - MAX} tane daha</a>` : ''}`}</section>`; };
  shell('bugun', `<div class="pagehead"><div><h1>${hi}, ${esc(name)}</h1><p class="lede">${dstr} · ${esc(roleLabel(S.profile))} görünümü · ${hotN ? `<b class="late-txt">${hotN} iş dikkat istiyor</b>` : 'Acil bekleyen iş yok'}</p></div>
      <div class="tlayout">${todayEdit ? `<button class="btn sm" id="treset" type="button" title="Kutuların yerini ve açık/küçük durumunu varsayılana döndürür">Varsayılana dön</button><button class="btn sm primary" id="tedit" type="button">Bitti</button>` : `<button class="btn sm" id="tedit" type="button" title="Kutuları sürükleyerek ya da oklarla yerleştirin; düzen hesabınıza kaydedilir">Düzeni değiştir</button>`}${bellBtn()}</div></div>
    ${countBanner()}
    ${todayEdit ? '<p class="note tedit-note">Kutuları tutup sürükleyin ya da ↑ ↓ ⇄ ile taşıyın. ▾ ile kutuyu küçültün. Düzen hesabınıza kaydedilir, her cihazda aynı görünür.</p>' : ''}
    <div class="tcols${todayEdit ? ' editing' : ''}">${cols.map((c, i) => `<div class="tcol" data-col="${i}">${c.map(panel).join('')}${todayEdit ? '<div class="tdrop" aria-hidden="true">Buraya bırakın</div>' : ''}</div>`).join('')}</div>
    ${more.length ? `<div class="tclear"><span>Diğer kutular: ${more.map(x => `<a href="${x.link}">${x.title} (${x.count ?? x.rows.length})</a>`).join(' · ')}</span></div>` : ''}
    ${secs.some(x => !x.rows.length) ? `<div class="tclear">${secs.filter(x => !x.rows.length).map(x => `<span>✓ ${x.empty}</span>`).join('')}</div>` : ''}`);
  bindBell();
  bindDelay();
  // mevcut ekrandaki düzeni oku ve kaydet
  const current = () => qa('.tcols .tcol').map(c => qa('.tday[data-sec]', c).map(p => p.dataset.sec));
  const persist = async (re = true) => { await savePref(TL_KEY, { cols: current(), min: [...minSet] }); if (re) viewToday(); };
  qa('.tday .tmin').forEach(b => b.onclick = () => { const id = b.closest('.tday').dataset.sec; minSet.has(id) ? minSet.delete(id) : minSet.add(id); persist(); });
  q('#tedit').onclick = async () => { if (todayEdit) { todayEdit = false; await persist(false); toast('Düzen kaydedildi'); return viewToday(); } todayEdit = true; viewToday(); };
  q('#treset') && (q('#treset').onclick = async () => { todayEdit = false; S.prefs = { ...(S.prefs || {}) }; delete S.prefs[TL_KEY];
    await sb.from('user_prefs').delete().eq('key', TL_KEY); toast('Varsayılan düzene dönüldü'); viewToday(); });
  if (!todayEdit) return;
  qa('.tday [data-mv]').forEach(b => b.onclick = () => { const p = b.closest('.tday'), col = p.parentNode, mv = b.dataset.mv;
    if (mv === 'up' && p.previousElementSibling) col.insertBefore(p, p.previousElementSibling);
    else if (mv === 'down' && p.nextElementSibling && p.nextElementSibling.classList.contains('tday')) col.insertBefore(p.nextElementSibling, p);
    else if (mv === 'side') { const other = qa('.tcols .tcol').find(c => c !== col); other.insertBefore(p, q('.tdrop', other)); }
    persist(false); b.focus(); });
  let drag = null;
  qa('.tcols .tday').forEach(p => { p.ondragstart = e => { drag = p; p.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', p.dataset.sec); } catch {} };
    p.ondragend = () => { p.classList.remove('dragging'); qa('.tday.dropbefore').forEach(x => x.classList.remove('dropbefore')); if (drag) persist(false); drag = null; }; });
  qa('.tcols .tcol').forEach(c => { c.ondragover = e => { if (!drag) return; e.preventDefault();
      const after = qa('.tday:not(.dragging)', c).find(p => e.clientY < p.getBoundingClientRect().top + p.offsetHeight / 2);
      qa('.tday.dropbefore').forEach(x => x.classList.remove('dropbefore'));
      if (after) { after.classList.add('dropbefore'); c.insertBefore(drag, after); } else c.insertBefore(drag, q('.tdrop', c)); };
    c.ondrop = e => e.preventDefault(); });
}
// Zil düğmesi + açılır bildirim kutusu (Bugün ve Yoklama sayfaları ortak)
let bellPop = null, bellW = 0;
const bellN = () => (S.unread || 0) > 99 ? '99+' : String(S.unread || 0);
const bellBtn = () => `<button type="button" class="btn sm bellbtn" aria-label="Bildirimler, ${S.unread || 0} okunmamış" aria-haspopup="dialog" aria-expanded="false" title="Bildirimler">${ICON.bell}<span class="bellb"${S.unread ? '' : ' hidden'}>${bellN()}</span></button>`;
function closeBell(){ if (!bellPop) return; bellPop.remove(); bellPop = null; document.removeEventListener('mousedown', bellOutside, true); window.removeEventListener('scroll', bellScroll, true); window.removeEventListener('resize', bellResize);
  qa('.bellbtn').forEach(b => b.setAttribute('aria-expanded', 'false')); }
// telefonda adres çubuğu / klavye yalnız yüksekliği değiştirir; kutu o yüzden kapanmasın
function bellResize(){ if (innerWidth !== bellW) closeBell(); }
function bellOutside(e){ if (bellPop && !bellPop.contains(e.target) && !e.target.closest('.bellbtn')) closeBell(); }
// kutunun kendi içindeki kaydırma kapatmasın; sayfa kayarsa kutu düğmeden ayrılır, kapat
function bellScroll(e){ if (bellPop && !bellPop.contains(e.target)) closeBell(); }
function bellSync(){ qa('.bellbtn').forEach(b => { const n = S.unread || 0, c = q('.bellb', b); b.setAttribute('aria-label', `Bildirimler, ${n} okunmamış`); c.textContent = bellN(); c.hidden = !n; }); }
const bellGo = n => n.ticket_id ? '#/support/' + n.ticket_id : n.link || '#/bildirimler';
const bellRows = () => { const L = S.notifList || []; return [...L.filter(n => !n.read_at), ...L.filter(n => n.read_at)]; };
function bellHtml(){
  const rows = bellRows();
  return `<div class="bellhead"><b>Bildirimler</b>${S.unread ? '<button type="button" class="linkbtn" data-all>Hepsini okundu say</button>' : ''}</div>
    <ul class="belllist">${rows.length ? rows.map(n => `<li data-nid="${n.id}" class="${n.read_at ? 'read' : 'unread'}"><a href="${esc(bellGo(n))}"><span class="tm">${notifText(n)}</span><span class="sub">${ago(n.created_at)}</span></a>${n.read_at ? '' : '<button type="button" class="linkbtn" data-rd>okundu</button>'}</li>`).join('') : '<li class="bellempty">Bildirim yok</li>'}</ul>
    <a class="bellfoot" href="#/bildirimler">Tüm bildirimler ve cihaz ayarları →</a>`;
}
function bellFill(){
  const el = bellPop; el.innerHTML = bellHtml();
  const find = li => (S.notifList || []).find(x => x.id === +li.dataset.nid);
  const mark = async n => { if (n.read_at) return true; const at = new Date().toISOString();
    const { error } = await sb.from('support_notifications').update({ read_at:at }).eq('id', n.id).is('read_at', null);
    if (error) { toast(dbErr(error), true); return false; }
    n.read_at = at; S.unread = Math.max(0, (S.unread || 0) - 1); bellSync(); return true; };
  qa('li[data-nid] a', el).forEach(a => a.onclick = async e => { e.preventDefault(); const n = find(a.closest('li')); if (!n) return; await mark(n); closeBell(); if (location.hash === bellGo(n)) route(); else location.hash = bellGo(n); });
  qa('[data-rd]', el).forEach(b => b.onclick = async () => { const li = b.closest('li'), n = find(li); if (n && await mark(n)) { li.className = 'read'; q('a', li).focus(); b.remove(); const all = q('[data-all]', el); if (all && !S.unread) all.remove(); } });
  const all = q('[data-all]', el);
  if (all) all.onclick = async () => { const { error } = await sb.from('support_notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
    if (error) return toast(dbErr(error), true); S.unread = 0; bellSync(); await loadNotifs(); bellSync(); if (bellPop === el) bellFill(); };
}
function bindBell(){
  closeBell();
  qa('.bellbtn').forEach(btn => btn.onclick = () => {
    if (bellPop) return closeBell();
    const el = document.createElement('div'); el.className = 'bellpop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Bildirimler');
    document.body.appendChild(el); bellPop = el; bellFill(); btn.setAttribute('aria-expanded', 'true');
    const r = btn.getBoundingClientRect(), w = el.offsetWidth;
    el.style.top = (r.bottom + 6) + 'px'; el.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
    el.style.maxHeight = Math.min(innerHeight * .7, innerHeight - r.bottom - 14) + 'px';
    el.onkeydown = e => { if (e.key === 'Escape') { closeBell(); btn.focus(); } };
    el.addEventListener('focusout', e => { if (e.relatedTarget && !el.contains(e.relatedTarget) && e.relatedTarget !== btn) closeBell(); });
    (q('button, a', el) || el).focus();
    setTimeout(() => { document.addEventListener('mousedown', bellOutside, true); window.addEventListener('scroll', bellScroll, true); bellW = innerWidth; window.addEventListener('resize', bellResize); }); });
}

// ---------------------------------------------------------------- RAPOR
let repYear = new Date().getFullYear();
function viewReport(){
  if (!S.deals.length) return shell('rapor', `<h1>Henüz kayıt yok</h1><p class="lede">${can('admin') ? 'Excel\'den hazırlanan veri dosyasını yükleyerek başla.' : 'Yönetici Excel verisini yükleyince rapor burada görünecek.'}</p>${can('admin') ? '<a class="btn primary" href="#/ice-aktar">Excel verisini içe aktar</a>' : ''}`);
  const Y = repYear, T = today();
  const live = S.deals.filter(d => !d.is_internal);
  const booked = y => live.filter(d => ['waiting','production','shipped'].includes(d.status) && yearOf(d.order_date) === y);
  const bookedY = booked(Y), bookedP = booked(Y-1);
  const sum = a => a.reduce((s,d) => s + (+d.amount_usd||0), 0);
  const prod = S.deals.filter(d => d.status === 'production');
  const late = prod.filter(d => d.requested_ship_date && d.requested_ship_date < T);
  const pipe = S.deals.filter(d => d.status === 'pipeline');
  const shippedY = S.deals.filter(d => d.status === 'shipped' && yearOf(shipDate(d)) === Y);
  const years = [...new Set(S.deals.map(d => yearOf(d.order_date)).filter(Boolean))].sort();
  const delta = sum(bookedP) ? Math.round((sum(bookedY)/sum(bookedP) - 1)*100) : null;

  // aylık
  const monthly = y => { const m = Array(12).fill(0); booked(y).forEach(d => m[+d.order_date.slice(5,7)-1] += +d.amount_usd||0); return m; };
  const mY = monthly(Y), mP = monthly(Y-1), mMax = Math.max(1, ...mY, ...mP);

  // ürün adetleri
  const units = {};
  const add = (d, key) => Object.entries(d.items||{}).forEach(([c,q]) => { units[c] = units[c] || {y:0, prod:0, pipe:0}; units[c][key] += +q; });
  booked(Y).forEach(d => add(d,'y')); prod.forEach(d => add(d,'prod')); pipe.forEach(d => add(d,'pipe'));
  const prodRows = S.products.filter(p => units[p.code]).map(p => ({...p, ...units[p.code], need: units[p.code].prod + units[p.code].pipe*0.1}));

  // ülkeler
  const byC = {}; bookedY.forEach(d => { const k = d.country || '—'; byC[k] = (byC[k]||0) + (+d.amount_usd||0); });
  const topC = Object.entries(byC).sort((a,b) => b[1]-a[1]).slice(0,8); const cMax = Math.max(1, ...topC.map(x=>x[1]));

  // fırsat aşamaları
  const byStage = ['qualify','advance','closing'].map(s => { const a = pipe.filter(d => d.stage === s); return [s, a.length, sum(a)]; });
  const sMax = Math.max(1, ...byStage.map(x=>x[2]));

  shell('rapor', `
  <div class="pagehead"><div><h1>Üretim ve satış raporu</h1><p class="lede">Rakamlar canlı veritabanından hesaplanır. Ciro, kazanılan siparişlerin sipariş tarihine göre toplamıdır (dahili siparişler hariç).</p></div>
    <label class="f" style="width:140px">Yıl<select id="yr">${years.map(y=>`<option ${y===Y?'selected':''}>${y}</option>`).join('')}</select></label></div>

  ${board(prod)}

  <div class="kpis">
    <div class="kpi"><div class="v">${fmtK(sum(bookedY))}</div><div class="l">${Y} sipariş cirosu</div><div class="d">${delta==null?'':`${delta>=0?'+':''}${delta}% · ${Y-1}: ${fmtK(sum(bookedP))}`}</div></div>
    <div class="kpi"><div class="v">${bookedY.length}</div><div class="l">${Y} kazanılan sipariş</div><div class="d">${shippedY.length} gönderildi</div></div>
    <div class="kpi"><div class="v">${prod.length}</div><div class="l">Üretimde</div><div class="d">${fmtK(sum(prod))} değerinde</div></div>
    <div class="kpi ${late.length?'alert':''}"><div class="v">${late.length}</div><div class="l">İstenen tarihi geçmiş</div><div class="d">${late.length?fmtK(sum(late)):'Geciken yok'}</div></div>
    <div class="kpi"><div class="v">${fmtK(sum(pipe))}</div><div class="l">Açık fırsat</div><div class="d">${pipe.length} fırsat</div></div>
  </div>

  <div class="grid g2">
    <section class="panel"><h2>Aylık sipariş cirosu</h2>
      <div class="legend"><span><i style="background:var(--data)"></i>${Y}</span><span><i style="background:var(--line)"></i>${Y-1}</span></div>
      <div class="bars" role="img" aria-label="${Y} ve ${Y-1} aylık sipariş cirosu">${mY.map((v,i)=>`<div class="m" title="${MONTHS[i]}: ${Y} ${fmtUSD(v)} · ${Y-1} ${fmtUSD(mP[i])}"><div class="pair"><div class="b prev" style="height:${mP[i]/mMax*100}%"></div><div class="b" style="height:${v/mMax*100}%"></div></div><div class="lbl">${MONTHS[i]}</div></div>`).join('')}</div>
    </section>
    <section class="panel"><h2>Açık fırsatlar (aşamaya göre)</h2>
      <div class="hbars">${byStage.map(([s,n,v]) => `<div class="hbar"><span class="k">${STAGES[s]} <span class="note">(${n})</span></span><span class="t"><i style="width:${v/sMax*100}%"></i></span><span class="n">${fmtK(v)}</span></div>`).join('')}</div>
      <h2 class="mt">${Y} ciro – ilk 8 ülke</h2>
      <div class="hbars">${topC.length ? topC.map(([c,v]) => `<div class="hbar"><span class="k">${esc(ctryName(c))}</span><span class="t"><i style="width:${v/cMax*100}%"></i></span><span class="n">${fmtK(v)}</span></div>`).join('') : '<p class="note">Bu yıl sipariş yok.</p>'}</div>
    </section>
  </div>

  <section class="mt"><h2>Ürün adetleri ve üretim ihtiyacı</h2>
    <p class="note" style="margin-top:-6px">Üretim ihtiyacı = üretimdeki siparişler + açık fırsatların %10'u (Excel'deki "Kaç üretelim" hesabı).</p>
    <div class="tablewrap"><table><thead><tr><th class="nosort">Ürün</th><th class="nosort num">${Y} sipariş</th><th class="nosort num">Üretimde</th><th class="nosort num">Fırsatlarda</th><th class="nosort num">Üretim ihtiyacı</th></tr></thead>
    <tbody>${prodRows.map(p => `<tr style="cursor:default"><td>${esc(p.name)} <span class="sub">${CATS[p.category]}</span></td><td class="num">${fmtN(p.y)}</td><td class="num">${fmtN(p.prod)}</td><td class="num">${fmtN(p.pipe)}</td><td class="num"><b>${Math.ceil(p.need)}</b></td></tr>`).join('')}</tbody></table></div>
  </section>`);
  q('#yr').onchange = e => { repYear = +e.target.value; viewReport(); };
  qa('.tl-row').forEach(r => r.onclick = () => location.hash = '#/kayit/' + r.dataset.id);
}

function board(prod){
  const T = today(), from = addDays(T, -45), to = addDays(T, 120), span = days(from, to);
  const pos = d => Math.max(0, Math.min(100, days(from, d)/span*100));
  const rows = [...prod].sort((a,b) => (a.requested_ship_date||'9999') < (b.requested_ship_date||'9999') ? -1 : 1);
  const ticks = []; { const d = new Date(from+'T00:00:00'); d.setDate(1); d.setMonth(d.getMonth()+1); while (ymd(d) < to) { const s = ymd(d); ticks.push(`<span style="left:${pos(s)}%">${MONTHS[d.getMonth()]}${d.getMonth()===0?' '+d.getFullYear():''}</span>`); d.setMonth(d.getMonth()+1);} }
  return `<section class="board"><div class="board-head"><h2>Sevkiyat takvimi — üretimdeki siparişler</h2>
    <div class="legend"><span><i style="background:var(--data-soft);border:1px solid var(--data)"></i>Sipariş → istenen sevk</span><span><i style="background:var(--amber-soft);border:1px solid var(--amber)"></i>14 gün içinde</span><span><i style="background:var(--red-soft);border:1px solid var(--red)"></i>Gecikmiş</span><span><i style="background:var(--violet);transform:rotate(45deg)"></i>Planlanan sevk</span></div></div>
    ${rows.length ? `<div class="tl" style="--lab:260px">
      <div class="tl-scale"><div></div><div class="ticks">${ticks.join('')}</div></div>
      ${rows.map(d => {
        const due = d.requested_ship_date, st = d.order_date || from;
        const left = pos(st), right = due ? pos(due) : left;
        const rem = due ? days(T, due) : null;
        const cls = rem == null ? '' : rem < 0 ? 'late' : rem <= 14 ? 'soon' : '';
        return `<div class="tl-row" data-id="${d.id}" title="${esc(refNo(d))} · ${esc(custName(d))}">
          <div class="tl-lab"><b>${esc(custName(d))}</b><span>${esc(refNo(d))} · ${esc(d.description)}</span></div>
          <div class="tl-track"><div class="tl-today" style="left:${pos(T)}%"></div>
            <div class="tl-bar ${cls}" style="left:${left}%;width:${Math.max(.6,right-left)}%"></div>
            ${due?`<div class="tl-due" style="left:${right}%"></div>`:''}
            ${d.planned_ship_date?`<div class="tl-plan" style="left:${pos(d.planned_ship_date)}%" title="Planlanan: ${fmtD(d.planned_ship_date)}"></div>`:''}
            <div class="tl-days ${cls}" style="left:${Math.min(right,88)}%">${rem==null?'tarih yok':rem<0?`${-rem} gün gecikti`:rem===0?'bugün':`${rem} gün`}</div>
          </div></div>`; }).join('')}
    </div>` : '<p class="tl-empty">Üretimde sipariş yok.</p>'}
  </section>`;
}

// ---------------------------------------------------------------- LİSTE
const listState = { q:'', year:'', month:'', basis:'', country:'', product:'', sort:'date', dir:-1 };
const MONTHS_LONG = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
const BASES = { order:['Sipariş tarihi', d => d.order_date || d.lead_date], ship:['Sevk tarihi', d => shipDate(d)], due:['İstenen sevk', d => d.requested_ship_date], lead:['Fırsat girişi', d => d.lead_date || d.order_date] };
const defBasis = tab => tab === 'shipped' ? 'ship' : tab === 'pipeline' || tab === 'lost' || tab === 'archived' ? 'lead' : 'order';
// üretimdeki siparişe bağlı alım talepleri (USD, bugünkü TCMB kuru): reddedilenler hariç, sipariş verilmiş / alınmış ile bekleyen ayrı.
// Bir talep birden çok siparişe bağlıysa her siparişte tam tutarıyla görünür (kullanıcı kararı). Kuru ya da tutarı olmayan "eksik" sayılır.
const PUR_BOUGHT = ['siparis_verildi', 'alindi', 'arsiv'];
async function loadProdCost(ids){
  if (!ids.length) return {};
  const { data, error } = await sb.from('purchase_deals').select('deal_id,purchases(id,status,total,currency)').in('deal_id', ids);
  if (error) return null;
  const rows = (data || []).filter(x => x.purchases && x.purchases.status !== 'reddedildi'), rate = { USD:1 };
  await Promise.all([...new Set(rows.map(x => x.purchases.currency || 'TRY'))].filter(c => c !== 'USD').map(async c => { const r = await fxRate(c, today()); rate[c] = r ? +r.usd_rate : null; }));
  const m = {};
  rows.forEach(({ deal_id, purchases:p }) => { const c = m[deal_id] || (m[deal_id] = { done:0, open:0, n:0, miss:0 }), k = rate[p.currency || 'TRY']; c.n++;
    if (p.total == null || !k) { c.miss++; return; } c[PUR_BOUGHT.includes(p.status) ? 'done' : 'open'] += +p.total * k; });
  return m;
}
const prodCostCell = (m, id) => { if (m === undefined) return '<span class="sub">…</span>'; if (m === null) return '<span class="sub">—</span>';
  const c = m[id]; if (!c) return '<span class="sub">talep yok</span>';
  return `<a href="#/alimlar?siparis=${id}" title="Bu siparişe bağlı ${c.n} alım talebi">${c.done + c.open ? fmtUSD(c.done + c.open) : '—'}</a>${c.done && c.open ? `<div class="sub">alındı ${fmtUSD(c.done)} · bekleyen ${fmtUSD(c.open)}</div>` : c.open ? '<div class="sub">tamamı bekliyor</div>' : ''}${c.miss ? `<div class="sub">${c.miss} talebin tutarı / kuru yok</div>` : ''}`; };
function viewList(tab){
  if (tab === 'waiting' && yOn('kayitlar/waiting')) return yWait();
  if (tab === 'pipeline' && yOn('kayitlar/pipeline')) return yPipe();
  if (tab === 'all' && yOn('kayitlar/all') && !yQuery()) return yAll();
  const T = today();
  let PC;
  // sekmeler bölüme göre: Üretim'den girilen sayfada satış sekmeleri yok (sol menüde bölüm değişmesin)
  const tabs = ['production', 'shipped'].includes(tab) ? { production:'Üretimde', shipped:'Gönderilenler' } : { pipeline:'Fırsatlar', waiting:'Beklemede', lost:'Kaybedilenler', archived:'Arşiv', all:'Tümü' };
  if (listState._tab !== tab) { listState._tab = tab; listState.basis = defBasis(tab); listState.sort = 'date'; listState.dir = -1; listState.stage = ''; const n = new Date(); listState.year = tab === 'shipped' || tab === 'pipeline' ? n.getFullYear() : ''; listState.month = tab === 'shipped' ? n.getMonth() + 1 : ''; }
  // fırsatlarda aşama süzgeci: açık aşamalar bu sekmede; Kazanıldı / Kaybedildi kapanan fırsatları (sipariş olanlar, kaybedilenler) getirir
  const PST = tab === 'pipeline' ? listState.stage || '' : '';
  const base = tab === 'all' ? S.deals : PST === 'won' || PST === 'lost' ? S.deals.filter(d => d.stage === PST) : S.deals.filter(d => d.status === tab && (!PST || d.stage === PST));
  const bdate = BASES[listState.basis][1];
  const years = [...new Set([...base.map(d => yearOf(bdate(d))).filter(Boolean), ...(listState.year ? [+listState.year] : [])])].sort().reverse(); // seçili yıl veride yoksa da seçenek kalsın
  const ctrs = [...new Set(base.map(d => d.country).filter(Boolean))].sort((a,b)=>ctryName(a).localeCompare(ctryName(b),'tr'));
  const draw = () => {
    const s = listState, ql = s.q.toLocaleLowerCase('tr');
    let rows = base.filter(d =>
      (!ql || [d.order_no,d.opp_no,custName(d),d.description,d.details,d.reseller,d.notes,d.other_note].join(' ').toLocaleLowerCase('tr').includes(ql)) &&
      (!s.year || yearOf(bdate(d)) === +s.year) &&
      (!s.month || (bdate(d) && +bdate(d).slice(5,7) === +s.month)) &&
      (tab === 'pipeline' || !s.country || d.country === s.country) &&
      (tab === 'pipeline' || !s.product || (d.items||{})[s.product]));
    const key = { date: d => d.order_date || d.lead_date || (d.created_at||'').slice(0,10), due: d => d.requested_ship_date || '9999', cust: d => custName(d).toLocaleLowerCase('tr'), amt: d => +d.amount_usd||0, ref: d => refNo(d) }[s.sort];
    rows.sort((a,b) => { const x = key(a), y = key(b); return (x<y?-1:x>y?1:0) * s.dir || b.id - a.id; });
    const total = rows.reduce((t,d) => t + (+d.amount_usd||0), 0);
    const ar = k => s.sort===k ? `<span class="ar">${s.dir>0?'▲':'▼'}</span>` : '';
    q('#tbl').innerHTML = rows.length ? `<table><thead><tr>
      <th data-s="ref">No ${ar('ref')}</th><th data-s="cust">Müşteri ${ar('cust')}</th><th class="nosort">Açıklama / ürünler</th>
      ${tab==='all'?'<th class="nosort">Durum</th>':''}
      <th data-s="date">${tab==='pipeline'?'Giriş':'Sipariş'} ${ar('date')}</th><th data-s="due">İstenen sevk ${ar('due')}</th>
      ${tab==='shipped'?'<th class="nosort">Sevk</th>':''}${tab==='pipeline'||tab==='production'?'<th class="nosort">Aşama</th>':''}${tab==='production'?'<th class="nosort num" title="Siparişe bağlı alım talepleri, USD (bugünkü kur)">Üretim maliyeti</th>':''}
      <th data-s="amt" class="num">Tutar ${ar('amt')}</th></tr></thead><tbody>
      ${rows.map(d => { const lt = d.status==='production' && d.requested_ship_date && d.requested_ship_date < T;
        return `<tr data-id="${d.id}"><td class="mono">${esc(refNo(d))}${d.order_no&&d.opp_no?`<div class="sub">${esc(d.opp_no)}</div>`:''}</td>
        <td>${esc(custName(d))}<div class="sub">${esc(ctryName(d.country))}</div></td>
        <td>${esc(d.description)}<div class="items">${Object.entries(d.items||{}).map(([c,q])=>`<span>${fmtN(q)}× ${esc(prodName(c))}</span>`).join('')}</div></td>
        ${tab==='all'?`<td>${pill(d.status)}</td>`:''}
        <td>${fmtD(d.order_date || d.lead_date)}</td><td class="${lt?'late-txt':''}">${fmtD(d.requested_ship_date)}${lt?`<div class="sub late-txt">${days(d.requested_ship_date,T)} gün gecikti</div>`:''}</td>
        ${tab==='shipped'?`<td>${fmtShip(d)}</td>`:''}${tab==='pipeline'?`<td>${STAGES[d.stage]}</td>`:''}${tab==='production'?`<td style="white-space:nowrap">${stgDots(d.id)}<div class="sub">${esc(stgNow(d.id))}</div></td>`:''}${tab==='production'?`<td class="num">${prodCostCell(PC, d.id)}</td>`:''}
        <td class="num">${fmtUSD(d.amount_usd)}${d.currency!=='USD'&&d.amount_orig?`<div class="sub">${fmtN(d.amount_orig)} ${esc(d.currency)}</div>`:''}</td></tr>`; }).join('')}
      <tr class="tfoot"><td colspan="${tab==='all'||tab==='shipped'||tab==='pipeline'||tab==='production'?6:5}">${rows.length} kayıt${s.year||s.month?` · ${BASES[s.basis][0].toLocaleLowerCase('tr')}: ${s.month?MONTHS_LONG[s.month-1]+' ':''}${s.year||'tüm yıllar'}`:''}</td>${tab==='production'?'<td></td>':''}<td class="num">${fmtUSD(total)}</td></tr>
      </tbody></table>` : `<div class="empty">Bu filtrelerle kayıt yok.${s.month?' <a href="#" id="allyear">Tüm yılı göster</a>':''}${can('sales','orders','admin')?' <a href="#/yeni">Yeni kayıt ekle</a>':''}</div>`;
    const ay = q('#allyear'); if (ay) ay.onclick = e => { e.preventDefault(); s.month = ''; q('#fm').value = ''; draw(); };
    qa('#tbl th[data-s]').forEach(th => { const k = th.dataset.s; th.tabIndex = 0; th.setAttribute('aria-sort', s.sort===k ? (s.dir>0 ? 'ascending' : 'descending') : 'none');
      th.onclick = () => { if (s.sort===k) s.dir*=-1; else { s.sort=k; s.dir = k==='cust'||k==='ref'||k==='due' ? 1 : -1; } draw(); const n = q(`#tbl th[data-s="${k}"]`); n && n.focus(); };
      th.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); th.onclick(); } }; });
    rowNav('#tbl tr[data-id]', 'id', 'kayit');
    q('#csv').onclick = () => csv(rows, `acrome-${tab}-${T}.csv`);
  };
  if (tab === 'production' && listState.sort === 'date') { listState.sort = 'due'; listState.dir = 1; }
  shell('kayitlar/' + (['lost', 'archived'].includes(tab) ? 'all' : tab), `<div class="pagehead"><div><h1>${{waiting:'Bekleyen siparişler',production:'Üretimdeki siparişler',pipeline:'Açık fırsatlar',shipped:'Gönderilen siparişler',lost:'Kaybedilen fırsatlar',archived:'Arşiv',all:'Tüm kayıtlar'}[tab]}</h1>
    <p class="lede">${tab==='archived'?'Excel\'in eski yıllarında kalan ve 2026 listesine taşınmamış fırsatlar.':'Satıra tıklayınca kaydın detayı açılır.'}</p></div>
    <div style="display:flex;gap:8px"><button class="btn" id="csv">CSV indir</button>${can('sales','orders','admin')?'<a class="btn primary" href="#/yeni">Yeni kayıt</a>':''}</div></div>
    <div class="toolbar"><div class="seg">${Object.entries(tabs).map(([k,v])=>`<button data-t="${k}" class="${k===tab?'on':''}">${v}</button>`).join('')}</div></div>
    <div class="toolbar">
      <input type="search" id="fq" placeholder="Ara: no, müşteri, açıklama…" value="${esc(listState.q)}" aria-label="Ara">
      <select id="fb" aria-label="Tarih esası" title="Yıl ve ay filtresi bu tarihe göre uygulanır">${Object.entries(BASES).map(([k,[l]])=>`<option value="${k}" ${listState.basis===k?'selected':''}>Tarih: ${l}</option>`).join('')}</select>
      <select id="fy" aria-label="Yıl"><option value="">Tüm yıllar</option>${years.map(y=>`<option ${+listState.year===y?'selected':''}>${y}</option>`).join('')}</select>
      <select id="fm" aria-label="Ay"><option value="">Tüm aylar</option>${MONTHS_LONG.map((m,i)=>`<option value="${i+1}" ${+listState.month===i+1?'selected':''}>${m}</option>`).join('')}</select>
      ${tab === 'pipeline' ? `<select id="fs" aria-label="Aşama"><option value="">Tüm açık aşamalar</option>${Object.entries(STAGES).map(([k, l]) => `<option value="${k}" ${PST === k ? 'selected' : ''}>${k === 'won' || k === 'lost' ? 'Kapanan: ' : ''}${l}</option>`).join('')}</select>` : `<select id="fc" aria-label="Ülke"><option value="">Tüm ülkeler</option>${ctrs.map(c=>`<option value="${c}" ${listState.country===c?'selected':''}>${esc(ctryName(c))}</option>`).join('')}</select>
      <select id="fp" aria-label="Ürün"><option value="">Tüm ürünler</option>${S.products.map(p=>`<option value="${p.code}" ${listState.product===p.code?'selected':''}>${esc(p.name)}</option>`).join('')}</select>`}
    </div><div class="tablewrap" id="tbl"></div>`);
  qa('[data-t]').forEach(b => b.onclick = () => location.hash = '#/kayitlar/' + b.dataset.t);
  q('#fq').oninput = e => { listState.q = e.target.value; draw(); };
  q('#fy').onchange = e => { listState.year = e.target.value; draw(); };
  q('#fm').onchange = e => { listState.month = e.target.value; draw(); };
  q('#fb').onchange = e => { listState.basis = e.target.value; viewList(tab); };
  q('#fc') && (q('#fc').onchange = e => { listState.country = e.target.value; draw(); });
  q('#fp') && (q('#fp').onchange = e => { listState.product = e.target.value; draw(); });
  q('#fs') && (q('#fs').onchange = e => { listState.stage = e.target.value; viewList(tab); });
  draw();
  const tblEl = q('#tbl');
  if (tab === 'production') loadProdCost(base.map(d => d.id)).then(m => { PC = m; if (q('#tbl') === tblEl) draw(); });
}
function csv(rows, name){
  const cols = [['No',refNo],['PROS',d=>d.opp_no],['Müşteri',custName],['Ülke',d=>ctryName(d.country)],['Açıklama',d=>d.description],['Aşama',d=>STAGES[d.stage]],['Durum',d=>STATUSES[d.status]],
    ['Fırsat girişi',d=>d.lead_date],['Sipariş tarihi',d=>d.order_date],['İstenen sevk',d=>d.requested_ship_date],['Planlanan sevk',d=>d.planned_ship_date],['Sevk tarihi',d=>d.ship_date],['Sevk ayı',d=>d.ship_month],
    ['Tutar USD',d=>d.amount_usd],['Para birimi',d=>d.currency],['Orijinal tutar',d=>d.amount_orig],...S.products.map(p=>[p.name,d=>(d.items||{})[p.code]||'']),['Diğer notu',d=>d.other_note],['Detay',d=>d.details],['Ödeme',d=>d.payment_terms],['Not',d=>d.notes]];
  const cell = v => { v = csvSafe(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g,'""') + '"' : v; };
  const txt = '﻿' + [cols.map(c=>c[0]).join(';'), ...rows.map(r => cols.map(c => cell(c[1](r))).join(';'))].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt],{type:'text/csv;charset=utf-8'})); a.download = name; a.click();
}

// ---------------------------------------------------------------- AYLIK GÖNDERİM RAPORU
const shipState = { year: null, month: '', exactOnly: false, cat: 'all' };
function viewShipments(){
  const all = S.deals.filter(d => d.status === 'shipped' && shipDate(d));
  const years = [...new Set(all.map(d => yearOf(shipDate(d))))].sort();
  if (!shipState.year || !years.includes(shipState.year)) shipState.year = years.includes(new Date().getFullYear()) ? new Date().getFullYear() : years[years.length-1];
  const st = shipState, Y = st.year;
  const pool = all.filter(d => yearOf(shipDate(d)) === Y && (!st.exactOnly || shipBasis(d) !== 'est'));
  const inMonth = d => !st.month || +shipDate(d).slice(5,7) === +st.month;
  const rows = pool.filter(inMonth).sort((a,b) => shipDate(a) < shipDate(b) ? -1 : 1);
  const live = rows.filter(d => !d.is_internal);
  const sum = a => a.reduce((t,d) => t + (+d.amount_usd||0), 0);
  const est = rows.filter(d => shipBasis(d) === 'est').length, monthOnly = rows.filter(d => shipBasis(d) === 'month').length;
  const prods = S.products.filter(p => st.cat === 'all' || p.category === st.cat);
  const unitsOf = arr => { const u = {}; arr.forEach(d => Object.entries(d.items||{}).forEach(([c,q]) => u[c] = (u[c]||0) + +q)); return u; };
  const sysUnits = Object.entries(unitsOf(rows)).filter(([c]) => (S.products.find(p=>p.code===c)||{}).category === 'sistem').reduce((t,[,q]) => t+q, 0);

  // aylık seriler
  const byM = Array.from({length:12}, (_,i) => pool.filter(d => +shipDate(d).slice(5,7) === i+1));
  const mVal = byM.map(a => sum(a.filter(d=>!d.is_internal))), mMax = Math.max(1, ...mVal);
  const mUnits = byM.map(unitsOf);
  const usedProds = prods.filter(p => mUnits.some(u => u[p.code]));
  const canShip = can('production','sales','orders','admin');

  shell('gonderim', `
  <div class="pagehead"><div><h1>Aylık gönderim raporu</h1>
    <p class="lede">Gönderilmiş siparişler sevk ayına göre. Gün bilinmiyorsa sevk ayı (Excel'in aylık toplamlarından) kullanılır; o da yoksa istenen sevk tarihi kullanılır ve ≈ ile gösterilir.</p></div>
    <div style="display:flex;gap:8px"><button class="btn" id="scsv">CSV indir</button></div></div>
  <div class="toolbar">
    <label class="f" style="width:120px">Yıl<select id="sy">${years.map(y=>`<option ${y===Y?'selected':''}>${y}</option>`).join('')}</select></label>
    <label class="f" style="width:150px">Ay<select id="sm"><option value="">Tüm yıl</option>${MONTHS.map((m,i)=>`<option value="${i+1}" ${+st.month===i+1?'selected':''}>${['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'][i]}</option>`).join('')}</select></label>
    <label class="f" style="width:170px">Ürün grubu<select id="sc"><option value="all">Tümü</option>${Object.entries(CATS).map(([k,v])=>`<option value="${k}" ${st.cat===k?'selected':''}>${v}</option>`).join('')}</select></label>
    <label style="display:flex;gap:6px;align-items:center;margin-top:20px;font-size:13px"><input type="checkbox" id="sx" ${st.exactOnly?'checked':''}> Tahmini olanları hariç tut</label>
  </div>
  ${est || monthOnly ? `<div class="banner">${rows.length} gönderimin ${rows.length-est-monthOnly} tanesinde sevk günü, <b>${monthOnly}</b> tanesinde yalnızca sevk ayı biliniyor${est?`; <b>${est}</b> tanesi istenen sevk tarihine göre tahmini sayıldı (≈)`:''}.${canShip?' Listeden gerçek sevk gününü girebilirsin.':''}</div>` : ''}

  <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    <div class="kpi"><div class="v">${rows.length}</div><div class="l">Gönderilen sipariş</div><div class="d">${st.month?MONTHS[st.month-1]+' '+Y:Y}</div></div>
    <div class="kpi"><div class="v">${fmtK(sum(live))}</div><div class="l">Gönderilen tutar</div><div class="d">dahili siparişler hariç</div></div>
    <div class="kpi"><div class="v">${fmtN(sysUnits)}</div><div class="l">Deney seti adedi</div><div class="d">kontrolcü ve SMD hariç</div></div>
    <div class="kpi"><div class="v">${new Set(rows.map(d=>d.country).filter(Boolean)).size}</div><div class="l">Ülke</div><div class="d">${new Set(rows.map(d=>d.customer_id)).size} müşteri</div></div>
  </div>

  <section class="panel"><h2>${Y} aylık gönderim tutarı</h2>
    <p class="note" style="margin-top:-6px">Bir aya tıklayınca liste o aya filtrelenir.</p>
    <div class="bars" style="height:200px">${mVal.map((v,i)=>`<button class="m" data-m="${i+1}" style="border:0;background:${+st.month===i+1?'var(--brand-soft)':'none'};cursor:pointer;border-radius:4px;padding:2px 0" title="${MONTHS[i]}: ${byM[i].length} sipariş, ${fmtUSD(v)}" aria-label="${MONTHS[i]}: ${byM[i].length} sipariş"><span style="font-size:11px;color:var(--muted)">${byM[i].length||''}</span><div class="pair"><div class="b" style="height:${v/mMax*100}%;width:60%;max-width:28px"></div></div><div class="lbl">${MONTHS[i]}</div></button>`).join('')}</div>
  </section>

  <section class="mt"><h2>Aylara göre gönderilen ürün adetleri — ${Y}</h2>
    <div class="tablewrap"><table><thead><tr><th class="nosort">Ürün</th>${MONTHS.map((m,i)=>`<th class="nosort num" style="${+st.month===i+1?'color:var(--brand)':''}">${m}</th>`).join('')}<th class="nosort num">Toplam</th></tr></thead><tbody>
    ${usedProds.length ? usedProds.map(p => { const t = mUnits.reduce((s,u)=>s+(u[p.code]||0),0); return `<tr style="cursor:default"><td>${esc(p.name)}</td>${mUnits.map((u,i)=>`<td class="num" style="${+st.month===i+1?'background:var(--brand-soft)':''}">${u[p.code]?fmtN(u[p.code]):''}</td>`).join('')}<td class="num"><b>${fmtN(t)}</b></td></tr>`; }).join('') : `<tr><td colspan="14" class="empty">Bu yıl ürün kalemi olan gönderim yok.</td></tr>`}
    </tbody></table></div></section>

  <section class="mt"><h2>Gönderilen siparişler${st.month?' — '+MONTHS[st.month-1]+' '+Y:' — '+Y}</h2>
    <div class="tablewrap">${rows.length ? `<table><thead><tr><th class="nosort">Sevk</th><th class="nosort">No</th><th class="nosort">Müşteri</th><th class="nosort">Açıklama / ürünler</th><th class="nosort num">Tutar</th></tr></thead><tbody>
    ${rows.map(d => `<tr data-id="${d.id}"><td style="white-space:nowrap">${d.ship_date ? fmtD(d.ship_date) : `${d.ship_month ? fmtShip(d) : `<span title="Sevk tarihi girilmemiş; istenen sevk tarihi">≈ ${fmtD(shipDate(d))}</span>`}${canShip?`<div><input type="date" class="shipin" data-sid="${d.id}" max="${today()}" min="${d.order_date||MIN_DATE}" aria-label="Gerçek sevk tarihi" style="min-height:28px;padding:2px 6px;font-size:12px;margin-top:4px;width:140px"></div>`:''}`}</td>
      <td class="mono">${esc(refNo(d))}</td><td>${esc(custName(d))}<div class="sub">${esc(ctryName(d.country))}</div></td>
      <td>${esc(d.description)}<div class="items">${Object.entries(d.items||{}).map(([c,q])=>`<span>${fmtN(q)}× ${esc(prodName(c))}</span>`).join('')}</div></td>
      <td class="num">${fmtUSD(d.amount_usd)}${d.is_internal?'<div class="sub">dahili</div>':''}</td></tr>`).join('')}
    <tr class="tfoot"><td colspan="4">${rows.length} sipariş</td><td class="num">${fmtUSD(sum(live))}</td></tr></tbody></table>` : '<div class="empty">Bu dönemde gönderim yok.</div>'}</div></section>`);

  q('#sy').onchange = e => { st.year = +e.target.value; viewShipments(); };
  q('#sm').onchange = e => { st.month = e.target.value; viewShipments(); };
  q('#sc').onchange = e => { st.cat = e.target.value; viewShipments(); };
  q('#sx').onchange = e => { st.exactOnly = e.target.checked; viewShipments(); };
  qa('.bars [data-m]').forEach(b => b.onclick = () => { st.month = String(+st.month === +b.dataset.m ? '' : b.dataset.m); viewShipments(); });
  rowNav('tr[data-id]', 'id', 'kayit');
  qa('.shipin').forEach(inp => inp.onchange = async () => {
    const d = S.deals.find(x => x.id === +inp.dataset.sid); const v = inp.value; if (!v) return;
    if (v > today()) return toast('Sevk tarihi gelecekte olamaz', true);
    if (d.order_date && v < d.order_date) return toast('Sevk tarihi sipariş tarihinden önce olamaz', true);
    const { items, customer_name, ...deal } = d;
    const { error } = await sb.rpc('save_deal', { p_deal: { ...deal, ship_date: v }, p_items: null, p_customer_name: null, p_customer_country: null });
    if (error) return toast(dbErr(error), true);
    d.ship_date = v; toast(`${refNo(d)} sevk tarihi kaydedildi`); viewShipments();
  });
  q('#scsv').onclick = () => {
    const cols = [['Sevk tarihi',d=>d.ship_date||''],['Sevk ayı',d=>d.ship_month||''],['Tarih esası',d=>({day:'Sevk tarihi',month:'Sevk ayı',est:'İstenen sevk (tahmini)'})[shipBasis(d)]],['Rapor tarihi',shipDate],['No',refNo],['Müşteri',custName],['Ülke',d=>ctryName(d.country)],['Açıklama',d=>d.description],['Tutar USD',d=>d.amount_usd],['Dahili',d=>d.is_internal?'Evet':''],...S.products.map(p=>[p.name,d=>(d.items||{})[p.code]||''])];
    const cell = v => { v = csvSafe(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g,'""') + '"' : v; };
    const txt = '﻿' + [cols.map(c=>c[0]).join(';'), ...rows.map(r => cols.map(c => cell(c[1](r))).join(';'))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt],{type:'text/csv;charset=utf-8'})); a.download = `acrome-gonderim-${Y}${st.month?'-'+String(st.month).padStart(2,'0'):''}.csv`; a.click();
  };
}

// ---------------------------------------------------------------- DETAY
function viewDetail(id){
  const d = S.deals.find(x => x.id === id);
  if (!d) return shell('', `<h1>Kayıt bulunamadı</h1><p><a href="#/kayitlar/all">Tüm kayıtlara dön</a>${can('sales','admin') ? ' · Silinmişse <a href="#/silinenler">Silinenler</a> listesindedir.' : ''}</p>`);
  const iss = S.issues.filter(i => i.deal_id === id && !i.resolved);
  const kv = (k,v) => v ? `<dt>${k}</dt><dd>${v}</dd>` : '';
  shell('kayitlar/' + d.status, `
  <p><a href="#/kayitlar/${d.status}">← ${STATUSES[d.status]} listesi</a></p>
  <div class="pagehead"><div><h1>${esc(custName(d))}</h1><p class="lede"><span class="mono">${esc(refNo(d))}</span>${d.order_no&&d.opp_no?` · ${esc(d.opp_no)}`:''} · ${esc(d.description)}</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">${pill(d.status)}
    ${can('sales','orders','admin') && d.status==='pipeline' && ['qualify','advance','closing'].includes(d.stage) ? `<select id="stsel" aria-label="Fırsat aşaması">${['qualify','advance','closing'].map(k => `<option value="${k}" ${d.stage === k ? 'selected' : ''}>${STAGES[k]}</option>`).join('')}</select>` : ''}
    ${can('sales','orders','admin') && d.status==='pipeline' ? `<a class="btn primary" href="#/duzenle/${d.id}?siparis">Siparişe çevir</a>`:''}
    ${can('sales','orders','admin') && d.status==='waiting' ? `<button class="btn primary" id="toprod">Üretime al</button>`:''}
    ${can('sales','orders','admin') && d.status==='production' ? `<button class="btn" id="towait">Beklemeye al</button>`:''}
    ${can('production') && !can('sales','orders','admin') && ['production','shipped'].includes(d.status) ? (d.status === 'production' && canStg('gonderim') ? '<button class="btn primary" id="shipbtn" type="button">Sevk bilgisi gir</button>' : `<a class="btn primary" href="#/duzenle/${d.id}">Sevk bilgisi gir</a>`) : ''}
    ${can('sales','orders','admin') ? `<a class="btn" href="#/duzenle/${d.id}">Düzenle</a>`:''}
    ${can('sales','admin') ? `<button class="btn danger" id="del">Sil</button>`:''}</div></div>
  ${d.status === 'waiting' ? (() => { const np = !canPay() ? null : (S.payments||[]).filter(p => p.deal_id === d.id && !p.received_at).sort((a,b) => (a.due_date||'').localeCompare(b.due_date||''))[0];
    return `<div class="banner info"><b>Beklemede:</b> üretime alınmadı. Beklenen ödeme vb. gelince "Üretime al" deyin; üretime bildirim o zaman gider.${np ? ` Gelmemiş ilk ödeme: ${payAmt(np, d.amount_usd) != null ? fmtUSD(payAmt(np, d.amount_usd)) : '—'} · vade ${fmtD(np.due_date)}.` : ''}</div>`; })() : ''}
  ${iss.length ? `<div class="banner"><b>Excel'den aktarımda düzeltilen alanlar:</b><br>${iss.map(i=>esc(i.message)).join('<br>')}</div>`:''}
  <div class="grid g2">
    <section class="panel"><h2>Bilgiler</h2><dl class="kv">
      ${kv('Ülke', esc(ctryName(d.country)))}${kv('Aşama', STAGES[d.stage])}${kv('Teklif no', esc(d.quote_no))}${kv('Bayi / aracı', esc(d.reseller))}
      ${kv('Fırsat girişi', d.lead_date && fmtD(d.lead_date))}${kv('Beklenen PO', d.expected_po_date && fmtD(d.expected_po_date))}${kv('Sipariş tarihi', d.order_date && fmtD(d.order_date))}
      ${kv('İstenen sevk', d.requested_ship_date && fmtD(d.requested_ship_date))}${kv('Planlanan sevk', d.planned_ship_date && fmtD(d.planned_ship_date))}${kv('Sevk tarihi', d.ship_date && fmtD(d.ship_date))}${kv('Sevk ayı', !d.ship_date && d.ship_month && fmtM(d.ship_month))}
      ${kv('Gecikme açıklaması', esc(d.delay_reason))}
    </dl></section>
    <section class="panel"><h2>Tutar ve ürünler</h2><dl class="kv">
      ${kv('Tutar (USD)', fmtUSD(d.amount_usd))}${d.currency!=='USD'?kv('Orijinal tutar', fmtN(d.amount_orig)+' '+d.currency):''}${d.currency!=='USD'&&d.fx_rate?kv('Kur', `1 ${esc(d.currency)} = ${(+d.fx_rate).toLocaleString('tr-TR',{maximumFractionDigits:6})} USD · ${d.fx_source==='elle'?'elle girildi':'TCMB döviz satış'}, ${fmtD(d.fx_date)}`):''}${kv('SMD satışı', d.smd_sales_usd!=null && fmtUSD(d.smd_sales_usd))}${kv('Ödeme notu', esc(d.payment_terms))}${d.is_internal?kv('Tür','Dahili (Acrome içi)'):''}
    </dl>
    ${Object.keys(d.items||{}).length ? `<table class="mt"><tbody>${Object.entries(d.items).map(([c,q])=>`<tr style="cursor:default"><td>${esc(prodName(c))}${c==='OTHER' && d.other_note ? `<div class="sub" style="white-space:pre-line">${esc(d.other_note)}</div>` : ''}</td><td class="num">${fmtN(q)}</td></tr>`).join('')}</tbody></table>`:'<p class="note">Ürün kalemi yok.</p>'}
    </section>
  </div>
  ${canPo() && (d.status !== 'pipeline' || canPoAdd()) ? '<section class="panel mt"><h2>Müşteri siparişi (PO)</h2><div id="dpo"><p class="sub" style="margin:0">Yükleniyor…</p></div></section>' : ''}
  ${payPanel(d)}
  ${stagePanel(d)}
  ${clBox(d)}
  <div id="dpur"></div>
  <div id="dbom"></div>
  <div id="dchain"></div>
  <div id="drisk"></div>
  ${rmaBox({ deal_id:d.id }, (S.rmas||[]).filter(x => x.deal_id === d.id), 'mt')}
  ${(S.tickets||[]).some(x => x.deal_id === d.id) ? `<section class="panel mt"><h2>Support konuları</h2><ul class="sugg">${S.tickets.filter(x => x.deal_id === d.id).map(x => `<li><a href="#/support/${x.id}"><span class="mono">#${x.id}</span> ${esc(x.subject)}</a> ${supPill(x.status)} <span class="sub">${fmtD(x.opened_at.slice(0,10))}</span></li>`).join('')}</ul></section>` : ''}
  <section class="panel mt"><h2>Açıklama ve notlar</h2><dl class="kv">${kv('Detay', esc(d.details))}${kv('Not', esc(d.notes))}${kv('Kaynak', esc(d.source))}${kv('Son güncelleme', new Date(d.updated_at).toLocaleString('tr-TR'))}</dl></section>`);
  bindStagePanel(d);
  loadClBox(d);
  loadRiskBox(d);
  loadBomLink(d);
  loadChain(d);
  const loadPo = async () => { if (!q('#dpo')) return; const { data, error } = await sb.from('record_files').select('*').eq('deal_id', id).order('id');
    if (error) return (q('#dpo').innerHTML = '<p class="sub" style="margin:0">Dosyalar okunamadı.</p>');
    fileList(q('#dpo'), data || [], { ...REC, kinds:{ po:'PO', diger:'Diğer' }, kind:'po', prefix:'d/' + id, link:{ deal_id:id }, canAdd:canPoAdd(), canDel: f => can('admin') || (canPoAdd() && f.uploaded_by === S.profile.id), empty:'PO dosyası eklenmemiş.', reload:loadPo }); };
  loadPo();
  sb.from('purchase_deals').select('note,purchases(id,item_name,status,qty,total,currency,supplier_id,supplier_text,requested_at)').eq('deal_id', id).then(({ data }) => {
    const rs = (data || []).filter(x => x.purchases).sort((a, b) => (b.purchases.requested_at || '').localeCompare(a.purchases.requested_at || '')), box = q('#dpur');
    if (!rs.length || !box) return;
    box.innerHTML = `<section class="panel mt"><h2>Bu siparişe bağlı alım talepleri <span class="sub">${rs.length}</span></h2><div class="tablewrap"><table><thead><tr><th class="nosort">Talep</th><th class="nosort num">Adet</th><th class="nosort num">Tutar</th><th class="nosort">Tedarikçi</th><th class="nosort">Durum</th></tr></thead><tbody>
      ${rs.map(({ note, purchases:p }) => `<tr data-pid="${p.id}"><td><a href="#/alimlar/${p.id}">${esc(p.item_name)}</a>${note ? `<div class="sub">${esc(note)}</div>` : ''}</td><td class="num">${p.qty == null ? '—' : fmtQ(p.qty)}</td><td class="num">${fmtMoney(p.total, p.currency)}</td><td>${esc(supName(p.supplier_id) || p.supplier_text || '') || '<span class="sub">—</span>'}</td><td>${purPill(p.status)}</td></tr>`).join('')}
      </tbody></table></div><p style="margin:8px 0 0"><a href="#/alimlar?siparis=${id}">Alımlar listesinde göster</a></p></section>`;
    qa('#dpur tr[data-pid]').forEach(r => r.onclick = () => location.hash = '#/alimlar/' + r.dataset.pid); });
  q('#stsel') && (q('#stsel').onchange = async e => { const v = e.target.value, { error } = await sb.from('deals').update({ stage:v }).eq('id', id); if (error) { e.target.value = d.stage; return toast(dbErr(error), true); }
    d.stage = v; toast('Aşama: ' + STAGES[v]); });
  q('#shipbtn') && (q('#shipbtn').onclick = () => shipDialog(d, () => viewDetail(id)));
  q('#toprod') && (q('#toprod').onclick = async e => {
    // üretime alırken planlanan sevk tarihi istenir; tarih seçilince ikinci düğmeyle onaylanır
    if (!q('#tpbox')) { e.target.insertAdjacentHTML('afterend', `<span id="tpbox" class="tpbox"><label class="f" style="display:inline-flex;gap:6px;align-items:center">Planlanan sevk <input type="date" id="tpship" value="${esc(d.planned_ship_date || d.requested_ship_date || '')}" min="${today()}"></label><button class="btn primary" id="tpok" type="button">Onayla, üretime al</button></span>`); e.target.hidden = true; q('#tpship').focus();
      q('#tpok').onclick = () => { const v = q('#tpship').value; if (!v) { q('#tpship').focus(); return toast('Planlanan sevk tarihini girin', true); } q('#toprod').dataset.ship = v; q('#toprod').hidden = false; q('#toprod').click(); }; return; }
    const ship = q('#toprod').dataset.ship; if (!ship) return;
    const { error } = await sb.from('deals').update({ status:'production', planned_ship_date:ship }).eq('id', id); if (error) return toast(dbErr(error), true);
    await loadAll(); toast('Üretime alındı'); viewDetail(id); });
  q('#towait') && (q('#towait').onclick = async e => {
    if (!confirmInline(e.target, 'Beklemeye alınsın mı? Üretimdeki listeden çıkar, üretime bildirim gider; onaylamak için tekrar bas')) return;
    const { error } = await sb.from('deals').update({ status:'waiting' }).eq('id', id); if (error) return toast(dbErr(error), true);
    await loadAll(); toast('Beklemeye alındı'); viewDetail(id); });
  const del = q('#del');
  if (del) del.onclick = async () => {
    if (del.dataset.c !== '1') { del.dataset.c = '1'; del.textContent = 'Silinenler\'e taşı'; return; }
    const { error } = await sb.from('deals').update({ deleted_at: new Date().toISOString() }).eq('id', id);
    if (error) return toast(dbErr(error), true);
    S.deals = S.deals.filter(x => x.id !== id); toast('Silinenler\'e taşındı; oradan geri alınabilir'); location.hash = '#/kayitlar/' + d.status;
  };
}

// siparişteki ürünlerin BOM'una bağlantı: eksik malzemeyi hesaplayıp siparişe bağlı talep açar
async function loadBomLink(d){
  const box = q('#dbom'); if (!box || !can('sales', 'orders', 'admin', 'production', 'purchasing', 'stock')) return;
  const codes = Object.keys(d.items || {}).filter(c => c !== 'OTHER'); if (!codes.length) return;
  await loadStock();
  const bs = (S.boms || []).filter(b => b.kind === 'product' && codes.includes(b.product_code) && (b.status || 'aktif') === 'aktif'), cnt = {};
  if (bs.length) { const r = await sb.from('bom_lines').select('bom_id').in('bom_id', bs.map(b => b.id)).range(0, 9999); (r.data || []).forEach(x => { cnt[x.bom_id] = (cnt[x.bom_id] || 0) + 1; }); }
  if (!box.isConnected) return;
  box.innerHTML = `<section class="panel mt"><h2>Eksik malzeme / BOM</h2><ul class="sugg">${codes.map(c => { const b = bs.find(x => x.product_code === c);
    return `<li>${esc(prodName(c))} × ${fmtN(d.items[c])} — ${b ? (cnt[b.id] ? `<a href="#/bom/${b.id}?siparis=${d.id}">Eksik malzemeyi hesapla ve talep aç →</a>` : `<span class="amber-txt">BOM'da kalem yok</span> <a href="#/bom/${b.id}">BOM'u aç</a>`) : '<span class="amber-txt">BOM tanımlı değil</span>'}</li>`; }).join('')}</ul></section>`;
}
// "Malzeme ve kalite" zaman çizelgesi: siparişe bağlı talep, teslim, giriş kontrolü, stok, uygunsuzluk, risk, RMA, sevk ve (yalnız tahsilatı görenlere) ödemeler; yetkisiz kalemler çizilmez
async function loadChain(d){
  const box = q('#dchain'); if (!box) return; const ev = [], T = today();
  const add = (t, tag, txt, href) => { if (t) ev.push({ t:String(t).slice(0, 10), tag, txt, href }); };
  add(d.order_date, 'Sipariş', 'Sipariş alındı');
  if (d.planned_ship_date && !d.ship_date) add(d.planned_ship_date, 'Sevk', 'Planlanan sevk');
  add(d.ship_date, 'Sevk', 'Gönderildi');
  if (canPay()) (S.payments || []).filter(p => p.deal_id === d.id).forEach(p => { const a = payAmt(p, d.amount_usd); add(p.due_date, 'Ödeme', `Vade${a != null ? ' · ' + fmtUSD(a) : ''}`, '#/tahsilat'); if (p.received_at) add(p.received_at, 'Ödeme', 'Ödeme alındı', '#/tahsilat'); });
  const pd = await sb.from('purchase_deals').select('purchases(id,item_name,status,qty,requested_at,expected_at,purchased_at,inspection_status)').eq('deal_id', d.id);
  const P = (pd.data || []).map(x => x.purchases).filter(Boolean), pids = P.map(p => p.id);
  P.forEach(p => { const h = '#/alimlar/' + p.id; add(p.requested_at, 'Talep', `${p.item_name} · talep açıldı`, h);
    if (p.status === 'siparis_verildi' && p.expected_at) add(p.expected_at, 'Termin', `${p.item_name} · tahmini termin`, h);
    if (p.status === 'alindi' && p.purchased_at) add(p.purchased_at, 'Teslim', `${p.item_name} · teslim alındı${p.inspection_status === 'bekliyor' ? ' · giriş kontrolü bekliyor' : ''}`, h); });
  const [ins, rm] = [pids.length ? await sb.from('purchase_inspections').select('purchase_id,result,item_name,qty,stocked,deviation_note,inspected_at').in('purchase_id', pids).is('voided_at', null) : { data:[] }, (S.rmas || []).filter(r => r.deal_id === d.id)];
  (ins.data || []).forEach(i => { const h = '#/alimlar/' + i.purchase_id, t = (i.inspected_at || '').slice(0, 10);
    add(t, 'Giriş kontrolü', `${i.item_name} · ${INS_ST[i.result]}${i.deviation_note ? ' — ' + i.deviation_note : ''}`, h); if (i.stocked) add(t, 'Stok', `${i.item_name} stoğa girdi (${fmtQ(i.qty)})`, h); });
  rm.forEach(r => add(r.requested_at, 'RMA', `${r.code} · ${RMA_ST[r.status] || r.status}`, '#/rma/' + r.id));
  const ors = [pids.length && `and(source_kind.eq.purchase,source_id.in.(${pids.join(',')}))`, rm.length && `and(source_kind.eq.rma,source_id.in.(${rm.map(r => r.id).join(',')}))`].filter(Boolean);
  const nc = ors.length ? await sb.from('ncr').select('id,no,title,opened_at,status').or(ors.join(',')) : { data:[] };
  (nc.data || []).forEach(n => add(n.opened_at, 'Uygunsuzluk', `${n.no} · ${n.title}`, '#/uygunsuzluk/' + n.id));
  if (can('kalite', 'admin', 'sales', 'orders')) { const rk = await sb.from('kys_row_deals').select('created_at,kys_records(id,label,code,project_id)').eq('deal_id', d.id);
    (rk.data || []).forEach(x => { const r = x.kys_records; if (r) add(x.created_at, 'Risk', r.label || 'Risk kaydı', canQ() ? (r.project_id ? `#/kalite/proje/${r.project_id}/${r.code}` : '#/kalite/i/' + r.code) : null); }); }
  if (!box.isConnected || ev.length < 2) return;
  ev.sort((a, b) => a.t.localeCompare(b.t));
  box.innerHTML = `<section class="panel mt"><h2>Malzeme ve kalite zaman çizelgesi <span class="sub">${ev.length}</span></h2><ol class="chain">${ev.map(e => `<li class="${e.t > T ? 'fut' : ''}"><span class="cdate">${fmtD(e.t)}</span><span class="ctag ct-${esc(e.tag.split(' ')[0].toLowerCase())}">${esc(e.tag)}</span>${e.href ? `<a href="${e.href}">${esc(e.txt)}</a>` : `<span>${esc(e.txt)}</span>`}</li>`).join('')}</ol></section>`;
}

// ==== Cihaz geçmişi (#/cihaz/<seri no>) ====
// Seri no yalnız checklist'te (ve nadiren RMA'da) tutuluyor; support, motor testi ve sevk cihaza değil siparişe bağlı, o yüzden siparişten gelir ve "sipariş" diye işaretlenir.
// Eşleştirme codeKey ile: büyük-küçük harf, boşluk, tire fark etmez (eski kayıtlar düzeltilmez).
const unitHref = s => '#/cihaz/' + encodeURIComponent(String(s).trim());
const unitLink = s => s ? `<a class="mono" href="${unitHref(s)}" onclick="event.stopPropagation()">${esc(s)}</a>` : '—';
async function viewUnit(raw){
  const sn = decodeURIComponent(raw || '').trim(), k = codeKey(sn), at = location.hash;
  shell('ara', '<div class="empty">Yükleniyor…</div>');
  const get = p => p.then(r => r.data || [], () => []);
  const [CL, RM] = await Promise.all([get(sb.from('checklists').select('id,deal_id,title,serial_no,result,check_date,checked_by,created_at')),
    get(sb.from('rma').select('id,code,status,serial_no,deal_id,ticket_id,product,requested_at,received_at,repaired_at,shipped_back_at,fault_reported'))]);
  const cl = CL.filter(c => codeKey(c.serial_no) === k);
  const dIds = [...new Set(cl.map(c => c.deal_id).concat(RM.filter(r => codeKey(r.serial_no) === k).map(r => r.deal_id)).filter(Boolean))];
  const D = dIds.map(id => S.deals.find(d => d.id === id)).filter(Boolean);
  // siparişe bağlı ama seri no'su boş RMA bu cihaz olabilir; başka seri no yazılıysa o cihazındır
  const rm = RM.filter(r => codeKey(r.serial_no) === k || (!r.serial_no && dIds.includes(r.deal_id)));
  const refs = D.map(refNo).filter(r => r !== '—');
  const [TK, MT, ST] = await Promise.all([dIds.length ? get(sb.from('support_tickets').select('id,subject,opened_at,closed_at,deal_id').in('deal_id', dIds)) : [],
    refs.length ? get(sb.from('motor_tests').select('id,order_ref,result,tested_at').not('order_ref', 'is', null)).then(L => L.filter(m => refs.some(r => codeKey(r) === codeKey(m.order_ref)))) : [],
    dIds.length ? get(sb.from('deal_stages').select('deal_id,stage,status,done_at').in('deal_id', dIds).eq('status', 'bitti')) : []]);
  const ev = [], add = (t, tag, txt, href, lvl) => { if (t) ev.push({ t:String(t).slice(0, 10), tag, txt, href, lvl }); };
  D.forEach(d => { const h = '#/kayit/' + d.id, o = `${refNo(d)} · ${custName(d)}`;
    add(d.order_date, 'Sipariş', o + ' · sipariş alındı', h, 'sipariş');
    ST.filter(s => s.deal_id === d.id).forEach(s => add(s.done_at, 'Aşama', `${(STG.find(g => g[0] === s.stage) || [, s.stage])[1]} bitti`, h, 'sipariş'));
    add(d.ship_date, 'Sevk', o + ' · gönderildi', h, 'sipariş'); });
  cl.forEach(c => add(c.check_date || c.created_at, 'Checklist', `${c.title}${c.result ? ' · ' + CL_RES[c.result][0] : ' · sonuç girilmedi'}${c.checked_by ? ' · ' + c.checked_by : ''}`, '#/checklist/' + c.id));
  const mtDays = {}; MT.forEach(m => { const t = (m.tested_at || '').slice(0, 10); (mtDays[t] = mtDays[t] || []).push(m); });
  Object.entries(mtDays).forEach(([t, L]) => { const bad = L.filter(m => m.result && m.result !== 'GEÇTİ').length;
    add(t, 'Motor testi', `${L.length} motor test edildi${bad ? ` · ${bad} uyarı/hata` : ''}`, '#/motor-test', 'sipariş'); });
  TK.forEach(t => { add(t.opened_at, 'Support', `${tCode(t)} · ${t.subject}`, '#/support/' + t.id, 'sipariş'); if (t.closed_at) add(t.closed_at, 'Support', `${tCode(t)} kapandı`, '#/support/' + t.id, 'sipariş'); });
  rm.forEach(r => { const h = '#/rma/' + r.id, lv = r.serial_no ? null : 'sipariş';
    add(r.requested_at, 'RMA', `${r.code} · ${r.fault_reported || RMA_ST[r.status] || ''}`.slice(0, 140), h, lv);
    add(r.received_at, 'RMA', `${r.code} · ürün teslim alındı`, h, lv); add(r.repaired_at, 'RMA', `${r.code} · onarıldı`, h, lv); add(r.shipped_back_at, 'RMA', `${r.code} · geri gönderildi`, h, lv); });
  if (location.hash !== at) return;
  ev.sort((a, b) => b.t.localeCompare(a.t));
  const T = today(), last = cl.slice().sort((a, b) => (b.check_date || '').localeCompare(a.check_date || ''))[0];
  const name = (cl[0] || rm.find(r => r.serial_no) || {}).serial_no || sn;
  shell('ara', `<div class="pagehead"><div><h1>Cihaz <span class="mono">${esc(name)}</span></h1>
    <p class="lede">${D.length ? D.map(d => `<a href="#/kayit/${d.id}">${esc(refNo(d))} · ${esc(custName(d))}</a>`).join(', ') : 'Bağlı sipariş bulunamadı'}${last ? ` · ${esc(last.title)}` : ''}. "sipariş" işaretli satırlar cihaza değil siparişin tamamına ait.</p></div><button class="btn noprint" id="uqr" type="button">QR etiketi</button></div>
    ${ev.length ? `<section class="panel"><h2>Geçmiş <span class="sub">${ev.length} · en yeni üstte</span></h2><ol class="chain">${ev.map(e => `<li class="${e.t > T ? 'fut' : ''}"><span class="cdate">${fmtD(e.t)}</span><span class="ctag ct-${esc(e.tag.split(' ')[0].toLowerCase())}">${esc(e.tag)}</span>${e.href ? `<a href="${e.href}">${esc(e.txt)}</a>` : `<span>${esc(e.txt)}</span>`}${e.lvl ? ' <span class="chip">' + e.lvl + '</span>' : ''}</li>`).join('')}</ol></section>`
      : `<div class="empty">"${esc(sn)}" seri numaralı kayıt bulunamadı. Seri no checklist'te veya RMA'da yazılı olmalı.</div>`}`);
  q('#uqr').onclick = () => qrLabel(unitHref(name), name, last ? last.title : '');
}

// siparişe bağlı riskler: şirket geneli risk kaydı (ACR-LS-RK-01) ve sipariş bir kalite projesine bağlıysa o projenin risk satırları (ACR-LS-RK-02); yalnız Kalite / Yönetici / Satış / Sipariş görür ve bağlar
async function loadRiskBox(d){
  const box = q('#drisk'); if (!box || !can('kalite', 'admin', 'sales', 'orders')) return;
  const pr = await sb.from('deals').select('kys_project_id').eq('id', d.id).maybeSingle(), pid = pr.error ? null : (pr.data || {}).kys_project_id || null;
  if (pid && !S.kysPN) await kysPNames().catch(() => {});
  const proj = pid ? (S.kysPN || []).find(p => p.id === pid) : null, pname = proj ? kPName(proj) : 'Proje';
  const draw = async () => {
    const [a, b, c] = await Promise.all([sb.from('kys_row_deals').select('row_id,kys_records(id,data,code,label,project_id)').eq('deal_id', d.id),
      sb.from('kys_records').select('id,data').eq('code', 'ACR-LS-RK-01').eq('kind', 'row').is('project_id', null).order('id'),
      pid ? sb.from('kys_records').select('id,data,label').eq('code', 'ACR-LS-RK-02').eq('kind', 'row').eq('project_id', pid).is('cancelled_at', null).order('id') : { data:[] }]);
    if (a.error || !box.isConnected) return;       // tablo yoksa ya da sayfa değiştiyse panel çizilmez
    const L = (a.data || []).map(x => x.kys_records).filter(Boolean), ids = L.map(x => x.id), gen = L.filter(r => !r.project_id), prj = L.filter(r => r.project_id);
    const Og = (b.data || []).filter(r => !ids.includes(r.id) && RK_OPEN.includes(rkG(r).st)), Op = (c.data || []).filter(r => !ids.includes(r.id));
    const rw = r => (r.data || {}).row || [], ttl = r => r.label || rw(r)[2] || rw(r)[0] || 'Risk';
    const sect = (title, rows, opts, k, href) => `<section class="panel mt"><h2>${esc(title)} <span class="sub">${rows.length}</span></h2>${rows.length ? `<ul class="sugg">${rows.map(r => { const w = rw(r);
      return `<li>${canQ() ? `<a href="${href}"><span class="mono">${esc(w[0] || '')}</span></a>` : `<span class="mono">${esc(w[0] || '')}</span>`} ${esc(k === 'g' ? (w[2] || ttl(r)) : ttl(r))} <a href="#" data-un="${r.id}" class="sub">kaldır</a></li>`; }).join('')}</ul>` : '<p class="sub" style="margin:0">Bağlı risk yok.</p>'}
      <p><select id="drsel${k}" aria-label="Risk"><option value="">Risk seç…</option>${opts.map(r => `<option value="${r.id}">${esc(k === 'g' ? `${rkG(r).w[0]} · ${rkG(r).w[2].slice(0, 70)}` : ttl(r).slice(0, 80))}</option>`).join('')}</select> <button type="button" class="btn sm" data-bind="${k}">Risk bağla</button></p></section>`;
    box.innerHTML = sect('Şirket geneli riskler', gen, Og, 'g', '#/kalite/i/ACR-LS-RK-01') + (pid || prj.length ? sect(`${pname} riskleri`, prj, Op, 'p', `#/kalite/proje/${pid}/ACR-LS-RK-02`) : '');
    qa('[data-bind]', box).forEach(btn => btn.onclick = e => busy(e.currentTarget, async () => { const v = +q('#drsel' + btn.dataset.bind).value; if (!v) return;
      const x = await sb.from('kys_row_deals').insert({ row_id:v, deal_id:d.id }).select('row_id'); if (x.error || !x.data || !x.data.length) return toast(x.error ? dbErr(x.error) : 'Bağlanamadı', true); toast('Risk bağlandı'); draw(); }));
    qa('[data-un]', box).forEach(l => l.onclick = async e => { e.preventDefault(); const x = await sb.from('kys_row_deals').delete().eq('row_id', +l.dataset.un).eq('deal_id', d.id).select('row_id');
      if (x.error || !x.data || !x.data.length) return toast(x.error ? dbErr(x.error) : 'Kaldırılamadı', true); draw(); }); };
  draw();
}

// ---------------------------------------------------------------- SİLİNENLER (satış + yönetici; RLS diğerlerine göstermez)
async function viewTrash(){
  shell('silinenler', '<div class="empty">Yükleniyor…</div>');
  const [{ data, error }] = await Promise.all([sb.from('v_deals').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending:false }), people()]);
  if (error) return shell('silinenler', `<div class="empty">${esc(dbErr(error))}</div>`);
  shell('silinenler', `<div class="pagehead"><div><h1>Silinenler</h1><p class="lede">Silinen sipariş ve fırsatlar. Geri alınan kayıt eski listesine döner; kalıcı silinen kayıt ödeme planı, checklist ve aşamalarıyla birlikte geri gelmez.</p></div></div>
  <div class="tablewrap">${data.length ? `<table><thead><tr><th class="nosort">No</th><th class="nosort">Müşteri</th><th class="nosort">Açıklama</th><th class="nosort">Durum</th><th class="nosort num">Tutar</th><th class="nosort">Silen</th><th class="nosort"></th></tr></thead><tbody>
    ${data.map(d => `<tr style="cursor:default"><td class="mono">${esc(refNo(d))}</td><td>${esc(custName(d))}</td><td>${esc(d.description)}</td><td>${pill(d.status)}</td><td class="num">${fmtUSD(d.amount_usd)}</td>
      <td>${esc(personName(d.deleted_by) || '—')}<div class="sub">${fmtDT(d.deleted_at)}</div></td>
      <td style="white-space:nowrap;text-align:right"><button class="btn sm" data-res="${d.id}">Geri al</button> <button class="btn sm danger" data-pur="${d.id}">Kalıcı sil</button></td></tr>`).join('')}
    </tbody></table>` : '<div class="empty">Silinen kayıt yok.</div>'}</div>`);
  qa('[data-res]').forEach(b => b.onclick = async () => {
    const { error } = await sb.from('deals').update({ deleted_at: null }).eq('id', +b.dataset.res); if (error) return toast(dbErr(error), true);
    await loadAll(); toast('Kayıt geri alındı'); location.hash = '#/kayit/' + b.dataset.res; });
  qa('[data-pur]').forEach(b => b.onclick = async () => {
    if (!confirmInline(b, 'Kalıcı silinir: ödeme planı, checklist ve aşamalar da gider. Onaylamak için tekrar bas')) return;
    const { error } = await sb.from('deals').delete().eq('id', +b.dataset.pur); if (error) return toast(dbErr(error), true);
    toast('Kalıcı olarak silindi'); viewTrash(); });
}

// ---------------------------------------------------------------- ÜRETİM AŞAMALARI (sipariş başına)
// Tedarik → Mekanik montaj → Elektronik → Yazılım / test → Paketleme → Gönderim. Her bölüm kendi aşamasını günceller
// (Kullanıcılar sayfasında kişiye bölüm atanır; bölümü boş olan Üretim rolü tüm aşamaları günceller).
const STG = [['tedarik','Tedarik','Tedarik'], ['mekanik','Mekanik montaj','Mekanik'], ['elektronik','Elektronik','Elektronik'], ['yazilim','Yazılım / test','Yazılım'], ['paketleme','Paketleme','Paketleme'], ['gonderim','Gönderim','Gönderim']];
const STG_ST = { bekliyor:'Bekliyor', devam:'Devam ediyor', bitti:'Bitti', gerekmiyor:'Gerekmiyor' };
const stgName = k => (STG.find(s => s[0] === k) || [k, k])[1];
const stOf = (id, k) => (S.stages || []).find(s => s.deal_id === id && s.stage === k) || { deal_id:id, stage:k, status:'bekliyor' };
const stgDone = s => s.status === 'bitti' || s.status === 'gerekmiyor';
const curStage = id => STG.find(([k]) => !stgDone(stOf(id, k)));
// bölümü seçili Satın alma kişisine Tedarik de kendi bölümü gibi görünür (can_stage ile aynı); bölümü boş olan tüm aşamaları görür
const myDeps = () => { const d = (S.profile && S.profile.departments) || []; return d.length && can('purchasing') && !d.includes('tedarik') ? ['tedarik', ...d] : d; };
const canStg = k => can('admin') || (k === 'gonderim' && can('orders')) || (k === 'tedarik' && can('purchasing')) || (can('production') && (!myDeps().length || myDeps().includes(k)));
const stgPill = st => `<span class="pill sg-${st}">${STG_ST[st]}</span>`;
const stgDots = id => `<span class="sgdots" title="${STG.map(([k, n]) => n + ': ' + STG_ST[stOf(id, k).status]).join(' · ')}">${STG.map(([k]) => `<i class="sg-${stOf(id, k).status}"></i>`).join('')}</span>`;
const stgNow = id => { const c = curStage(id); if (!c) return 'Tamamlandı'; const s = stOf(id, c[0]); return c[1] + (s.status === 'devam' ? ' · devam ediyor' : ''); };
// sipariş bu aşamada ne zamandan beri: devam ediyorsa başlama anı, değilse önceki aşamanın bitişi (yoksa sipariş tarihi)
const stgWait = d => { const c = curStage(d.id); if (!c) return null; const s = stOf(d.id, c[0]);
  let t = s.status === 'devam' && s.started_at ? s.started_at : STG.slice(0, STG.findIndex(x => x[0] === c[0])).map(([k]) => stOf(d.id, k).done_at).filter(Boolean).sort().pop() || d.order_date;
  return t ? Math.max(0, Math.floor((Date.now() - new Date(t.length === 10 ? t + 'T00:00:00' : t)) / 864e5)) : null; };
async function loadStages(){ const { data, error } = await sb.from('deal_stages').select('*'); S.stages = error ? [] : data || []; }
async function setStage(d, k, status, note, ship){
  const { data, error } = await sb.rpc('deal_stage_set', { p_deal:d.id, p_stage:k, p_status:status, p_note:note ?? null, p_ship_date:ship || null });
  if (error) { toast(/yetkiniz yok/.test(error.message) ? `Bu aşama ${stgName(k)} bölümünün işi` : dbErr(error), true); return false; }
  S.stages = (S.stages || []).filter(s => !(s.deal_id === d.id && s.stage === k)).concat(data ? [data] : []);
  if (k === 'gonderim' && status === 'bitti') { d.status = 'shipped'; d.ship_date = ship; toast(`${refNo(d)} gönderildi olarak kaydedildi`); }
  else toast(`${refNo(d)} · ${stgName(k)}: ${STG_ST[status]}`);
  return true;
}
// aşama satırındaki butonlar (detay sayfası ve pano kartı ortak)
// Gönderildi penceresi (aşama paneli, pano kartı ve "Sevk bilgisi gir" ortak): sevk tarihi, ödeme planı uyarısı (engel değil), Onayla
async function shipDialog(d, after){
  let noPlan = false;
  if (!d.is_internal) {
    if (canPay()) noPlan = !(S.payments || []).some(p => p.deal_id === d.id);
    else if (canPayPlan()) { const r = await sb.rpc('deal_payment_plan', { p_deal:d.id }); noPlan = !r.error && !(r.data || []).length; }
  }
  const ov = document.createElement('div'); ov.className = 'dlg-ov';
  ov.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgt"><h2 id="dlgt">${esc(refNo(d))} gönderildi olarak işaretlensin mi?</h2>
    <label class="f">Sevk tarihi<input type="date" id="dlgd" value="${today()}" max="${today()}" min="${d.order_date || MIN_DATE}"></label>
    ${noPlan ? '<p class="banner">Bu siparişin ödeme planı girilmemiş. Yine de gönderebilirsiniz.</p>' : ''}
    <p class="dlgact"><button class="btn" id="dlgx" type="button">Vazgeç</button><button class="btn primary" id="dlgok" type="button">Onayla</button></p></div>`;
  document.body.appendChild(ov);
  const di = q('#dlgd', ov), onKey = e => { if (e.key === 'Escape') close(); }, close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  document.addEventListener('keydown', onKey); di.focus();
  q('#dlgx', ov).onclick = close; ov.onclick = e => { if (e.target === ov) close(); };
  q('#dlgok', ov).onclick = async e => { const v = di.value;
    if (!v) return fErr(di, 'Sevk tarihini girin'); if (v > today()) return fErr(di, 'Sevk tarihi gelecekte olamaz'); if (d.order_date && v < d.order_date) return fErr(di, 'Sevk tarihi sipariş tarihinden önce olamaz');
    e.target.disabled = true; if (await setStage(d, 'gonderim', 'bitti', null, v)) { close(); after && after(); } else e.target.disabled = false; };
}
function stgActions(d, k, compact){
  if (d.status !== 'production' || !canStg(k)) return '';
  const s = stOf(d.id, k), b = (st, t, cls = '') => `<button class="btn sm ${cls}" data-sg="${k}" data-to="${st}" type="button">${t}</button>`;
  if (k === 'gonderim' && s.status !== 'bitti') return `<button class="btn sm primary" data-ship="1" type="button">Gönderildi</button>`;
  if (s.status === 'bekliyor') return b('devam', 'Başladı') + b('bitti', 'Bitti', 'primary') + (compact ? '' : b('gerekmiyor', 'Gerekmiyor'));
  if (s.status === 'devam') return b('bitti', 'Bitti', 'primary') + (compact ? '' : b('bekliyor', 'Bekliyor\'a al'));
  return compact ? '' : b(s.status === 'bitti' ? 'devam' : 'bekliyor', 'Geri al');
}
function bindStgActions(root, d, after){
  qa('[data-ship]', root).forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); shipDialog(d, after); });
  qa('[data-sg]', root).forEach(btn => btn.onclick = async e => {
    e.preventDefault(); e.stopPropagation();
    const k = btn.dataset.sg, to = btn.dataset.to, wrap = btn.closest('[data-stgrow]') || root;
    const noteEl = q(`[data-sn="${k}"]`, wrap), ship = (q(`[data-sd="${k}"]`, wrap) || {}).value;
    btn.disabled = true;
    if (await setStage(d, k, to, noteEl ? noteEl.value : null, ship)) after(); else btn.disabled = false;
  });
  qa('[data-sns]', root).forEach(btn => btn.onclick = async () => { const k = btn.dataset.sns, s = stOf(d.id, k), el = q(`[data-sn="${k}"]`, root);
    if (await setStage(d, k, s.status, el.value)) after(); });
}
const ago2 = t => t ? new Date(t).toLocaleString('tr-TR', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' }) : '';
function stagePanel(d){
  if (d.status !== 'production' && !(S.stages || []).some(s => s.deal_id === d.id)) return '';
  const c = curStage(d.id);
  return `<section class="panel mt" id="stgp"><h2>Üretim aşamaları <span class="sub" style="font-weight:400">· ${d.status === 'production' ? 'şu an: <b>' + esc(stgNow(d.id)) + '</b>' + (c && stgWait(d) ? ` · ${stgWait(d)} gündür bu aşamada` : '') : esc(STATUSES[d.status])}</span></h2>
    <ol class="stglist">${STG.map(([k, n], i) => { const s = stOf(d.id, k), edit = d.status === 'production' && canStg(k);
      return `<li class="stgrow${c && c[0] === k ? ' cur' : ''}" data-stgrow="${k}"><span class="sgn sg-${s.status}">${stgDone(s) ? '✓' : i + 1}</span>
        <div class="stgmain"><div class="stghead"><b>${n}</b> ${stgPill(s.status)} ${s.updated_by_name ? `<span class="sub">${esc(s.updated_by_name)} · ${ago2(s.updated_at)}</span>` : ''}</div>
          ${edit && (!stgDone(s) || s.note) ? `<div class="stgnote"><input type="text" data-sn="${k}" value="${esc(s.note || '')}" placeholder="Not (isteğe bağlı): eksik parça, bekleyen iş…" maxlength="300" aria-label="${n} notu"><button class="btn sm" data-sns="${k}" type="button" title="Yalnız notu kaydet">Notu kaydet</button></div>`
            : s.note ? `<div class="sub">${esc(s.note)}</div>` : ''}</div>
        <div class="stgact">${stgActions(d, k, false)}</div></li>`; }).join('')}</ol>
    ${d.status === 'production' && !STG.some(([k]) => canStg(k)) ? '<p class="note">Aşamaları her bölüm kendisi günceller; sizin rolünüzde aşama güncelleme yetkisi yok.</p>' : ''}
    <details class="mt" id="stgh"><summary>Aşama geçmişi</summary><div class="sub" id="stghb">Yükleniyor…</div></details></section>`;
}
function bindStagePanel(d, after){
  const p = q('#stgp'); if (!p) return;
  bindStgActions(p, d, after || (() => viewDetail(d.id)));
  q('#stgh').addEventListener('toggle', async e => { if (!e.target.open || e.target.dataset.l) return; e.target.dataset.l = 1;
    const { data } = await sb.from('deal_stage_events').select('*').eq('deal_id', d.id).order('at', { ascending:false }).limit(50);
    q('#stghb').innerHTML = (data || []).length ? `<ul class="stgev">${data.map(x => `<li><span class="sub">${ago2(x.at)}</span> <b>${esc(x.actor_name || '')}</b> · ${esc(stgName(x.stage))}: ${esc(STG_ST[x.old_status] || x.old_status || '')} → <b>${esc(STG_ST[x.new_status] || x.new_status)}</b>${x.note ? ` · <i>${esc(x.note)}</i>` : ''}</li>`).join('')}</ul>` : 'Henüz değişiklik yok.'; });
}

// Üretim hattı: her satır bir sipariş, her durak bir aşama. Aşamalar aynı anda sürebildiği için her durak kendi durumunu gösterir.
const hatState = { f:'' };
let hatMat;   // siparişe bağlı alımlar: undefined yükleniyor, null okunamadı, { sipariş id: [alım] }
const boardView = () => { const v = (S.prefs || {}).board_view; return ['takvim', 'pano'].includes(v) ? v : 'hat'; };
const boardTabs = () => `<div class="seg" role="group" aria-label="Görünüm">${[['hat', 'Hat'], ['takvim', 'Takvim'], ['pano', 'Pano']].map(([k, l]) => `<button type="button" data-bv="${k}" class="${boardView() === k ? 'on' : ''}" aria-pressed="${boardView() === k}">${l}</button>`).join('')}</div>`;
const boardDeps = () => myDeps().length ? `<div class="seg"><button type="button" data-bm="0" class="${boardState.mine ? '' : 'on'}">Tüm aşamalar</button><button type="button" data-bm="1" class="${boardState.mine ? 'on' : ''}">Benim bölümüm (${myDeps().map(stgName).join(', ')})</button></div>` : '';
function boardBind(){
  qa('[data-bv]').forEach(b => b.onclick = () => { savePref('board_view', b.dataset.bv); viewBoard(); });
  qa('[data-bm]').forEach(b => b.onclick = () => { boardState.mine = b.dataset.bm === '1'; viewBoard(); });
}
const hatDue = d => d.planned_ship_date || d.requested_ship_date;
const hatSort = (a, b) => (hatDue(a) || '9999').localeCompare(hatDue(b) || '9999');
// sipariş bu aşamada iş bekliyor: çalışılıyor ya da sıradaki ilk aşama
const hatAt = (d, k) => stOf(d.id, k).status === 'devam' || (curStage(d.id) || [])[0] === k;
const hatCls = (d, k) => { const s = stOf(d.id, k).status; return s === 'bekliyor' && d.status === 'production' && hatAt(d, k) ? 'sira' : s; };
const hatLine = d => { const late = d.status === 'production' && hatDue(d) && hatDue(d) < today(), nm = c => c === 'sira' ? 'Sırada' : STG_ST[c];
  return `<span class="hline${late ? ' late' : ''}" role="img" aria-label="${STG.map(([k, n]) => `${n}: ${nm(hatCls(d, k))}`).join(', ')}">${STG.map(([k, n], i) => { const c = hatCls(d, k);
    return `<i class="${i && stgDone(stOf(d.id, STG[i - 1][0])) ? 'p' : ''}" title="${n}: ${nm(c)}"><b class="hs-${c}">${c === 'bitti' ? '✓' : ''}</b></i>`; }).join('')}</span>`; };
const hatItems = d => Object.entries(d.items || {}).map(([c, n]) => `${fmtN(n)}× ${prodName(c)}`).join(', ') || d.description || '';
const hatShip = d => { const v = hatDue(d), T = today(); if (!v) return '<span class="amber-txt">Tarih yok</span>'; const n = days(T, v);
  return `${n < 0 ? `<span class="late-txt">${-n} gün gecikti</span>` : n === 0 ? '<span class="amber-txt">Bugün</span>' : n <= 7 ? `<span class="amber-txt">${n} gün kaldı</span>` : `${n} gün kaldı`}<span class="sub">${d.planned_ship_date ? 'Plan' : 'İstenen'} ${fmtD(v)}</span>`; };
const matOpen = d => ((hatMat || {})[d.id] || []).filter(p => PUR_OPEN.includes(p.status));
const matLate = p => p.status === 'siparis_verildi' && p.expected_at && p.expected_at < today();
const hatMatTxt = d => { if (hatMat === undefined) return '<span class="sub">…</span>'; if (hatMat === null) return '<span class="sub">Okunamadı</span>';
  const o = matOpen(d), l = o.filter(matLate).length; return !(hatMat[d.id] || []).length ? '<span class="sub">Bağlı talep yok</span>' : l ? `<span class="late-txt">${l} parçanın termini geçti</span>` : o.length ? `<span class="amber-txt">${o.length} parça bekleniyor</span>` : '<span class="green-txt">Malzeme geldi</span>'; };
async function loadHatMat(ids){
  if (!ids.length) return {};
  const { data, error } = await sb.from('purchase_deals').select('deal_id,purchases(id,item_name,status,qty,expected_at)').in('deal_id', ids);
  if (error) return null;
  const m = {}; (data || []).forEach(x => { if (x.purchases && x.purchases.status !== 'reddedildi') (m[x.deal_id] ||= []).push(x.purchases); }); return m;
}
function viewHat(){
  const T = today(), deps = myDeps(), mine = boardState.mine && deps.length, prod = S.deals.filter(d => d.status === 'production').sort(hatSort), wait = S.deals.filter(d => d.status === 'waiting').sort(hatSort);
  shell('uretim-pano', `<div class="pagehead"><div><h1>Üretim panosu</h1><p class="lede">Her satır bir sipariş, her durak bir aşama. Satıra basınca ayrıntı ve aşama düğmeleri sağda açılır.</p></div></div>
    <div class="toolbar noprint">${boardTabs()}${boardDeps()}<div class="seg" id="hatf"></div></div><div id="hat"></div>
    <div class="hleg"><span><b class="hs-bitti">✓</b>Bitti</span><span><b class="hs-devam"></b>Devam ediyor</span><span><b class="hs-sira"></b>Sırada, başlanmadı</span><span><b class="hs-gerekmiyor"></b>Gerekmiyor</span></div>`);
  const box = q('#hat');
  const row = d => `<button type="button" class="hrow" data-h="${d.id}"><span class="hname"><b>${esc(custName(d))}</b><span class="sub"><span class="mono">${esc(refNo(d))}</span> · ${esc(hatItems(d))}</span></span>${hatLine(d)}<span class="hship">${hatShip(d)}</span><span class="hmat">${hatMatTxt(d)}${d.status === 'production' && stgWait(d) ? `<span class="sub">${esc((curStage(d.id) || [])[2] || '')}: ${stgWait(d)} gündür</span>` : ''}</span></button>`;
  const draw = () => {
    const base = prod.filter(d => !mine || deps.some(k => hatAt(d, k))), f = d => !hatState.f || (hatState.f === 'late' ? hatDue(d) && hatDue(d) < T : matOpen(d).length > 0);
    const A = base.filter(f), B = mine ? [] : wait.filter(f), nM = hatMat ? [...base, ...(mine ? [] : wait)].filter(d => matOpen(d).length).length : '';
    q('#hatf').innerHTML = [['', 'Hepsi'], ['late', `Geciken ${base.concat(mine ? [] : wait).filter(d => hatDue(d) && hatDue(d) < T).length}`], ['mat', `Malzeme bekleyen ${nM}`]].map(([k, l]) => `<button type="button" data-hf="${k}" class="${hatState.f === k ? 'on' : ''}" aria-pressed="${hatState.f === k}">${l}</button>`).join('');
    box.innerHTML = `<div class="hat"><div class="hrow hd"><span>Sipariş</span><span class="hhead">${STG.map(([k, n, sn]) => { const c = prod.filter(d => hatAt(d, k)).length; return `<span class="${c ? '' : 'z'}${deps.includes(k) ? ' mine' : ''}" title="${n}: ${c} siparişte çalışılıyor ya da sırada"><b>${c}</b>${sn}</span>`; }).join('')}</span><span>Sevk</span><span>Malzeme</span></div>
      ${A.map(row).join('')}${B.length ? `<div class="hgrp">Üretime alınmayı bekleyen ${B.length} sipariş</div>${B.map(row).join('')}` : ''}${A.length + B.length ? '' : '<p class="tok">Bu süzgece uyan sipariş yok.</p>'}</div>`;
    qa('[data-hf]').forEach(b => b.onclick = () => { hatState.f = b.dataset.hf; draw(); q(`[data-hf="${hatState.f}"]`).focus(); });
    qa('[data-h]', box).forEach(b => b.onclick = () => openHat(+b.dataset.h));
  };
  boardBind(); draw();
  loadHatMat([...prod, ...wait].map(d => d.id)).then(m => { hatMat = m && Object.fromEntries([...prod, ...wait].map(d => [d.id, m[d.id] || []])); if (q('#hat') !== box) return; const a = document.activeElement, h = a && a.dataset && a.dataset.h; draw(); if (h) q(`[data-h="${h}"]`)?.focus(); const p = q('.hpeek'); if (p) fillHat(+p.dataset.id); });
}
// sağdan açılan sipariş paneli; sayfa değişince route() kapatır
let hatKey, hatAfter = null;   // hatAfter: panelde aşama değişince arkadaki sayfayı yeniden çizen işlev
function closeHat(){
  const o = q('.hpeek-ov'); if (!o) return; const id = q('.hpeek').dataset.id; o.remove(); document.removeEventListener('keydown', hatKey); document.body.classList.remove('hlock'); q(`#main [data-h="${id}"],#main [data-yo="${id}"]`)?.focus();
}
function openHat(id, after){
  closeHat(); hatAfter = after || viewBoard; const o = document.createElement('div'); o.className = 'hpeek-ov noprint'; o.innerHTML = `<aside class="hpeek" role="dialog" aria-modal="true" aria-labelledby="hpt" data-id="${id}"></aside>`;
  document.body.appendChild(o); document.body.classList.add('hlock'); o.onclick = e => { if (e.target === o) closeHat(); };
  hatKey = e => { if (q('.dlg-ov')) return;   // üstte Gönderildi penceresi açık
    if (e.key === 'Escape') return closeHat();
    if (e.key === 'Tab') { const L = qa('.hpeek a,.hpeek button,.hpeek input,.hpeek summary').filter(x => x.offsetParent && !x.disabled), a = L[0], z = L[L.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } };
  document.addEventListener('keydown', hatKey); fillHat(id); q('.hpeek [data-hx]').focus();
  if (!hatMat || !(id in hatMat)) loadHatMat([id]).then(m => { hatMat = m && { ...(hatMat || {}), [id]:m[id] || [] }; fillHat(id); });
}
function hatWhy(d){
  if (d.status === 'waiting') return ['Üretime alınmayı bekliyor', canPay() && (S.payments || []).some(p => p.deal_id === d.id && !p.received_at) ? 'Gelmemiş ödemesi var.' : 'Üretime alma, sipariş sayfasından yapılır.'];
  const on = STG.filter(([k]) => stOf(d.id, k).status === 'devam').map(s => s[1]), c = curStage(d.id), o = matOpen(d), l = o.filter(matLate)[0], n = c && stOf(d.id, c[0]).note;
  return [on.length ? on.join(', ').replace(/, ([^,]*)$/, ' ve $1') + ' devam ediyor' : c ? c[1] + ' sırada' : 'Aşamalar tamamlandı', l ? `${l.item_name} bekleniyor, termini ${days(l.expected_at, today())} gün önce geçti.` : d.delay_reason || n || (o.length ? `${o.length} parçanın alımı sürüyor.` : 'Bağlı açık alım görünmüyor.')];
}
function fillHat(id){
  const p = q('.hpeek'), d = S.deals.find(x => x.id === id); if (!p) return; if (!d) return closeHat();
  if (p.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;   // not yazılıyor
  const had = p.contains(document.activeElement), [t, w] = hatWhy(d), late = d.status === 'production' && hatDue(d) && hatDue(d) < today(), M = (hatMat || {})[id] || [], pay = canPay() ? (S.payments || []).filter(x => x.deal_id === id).sort((a, b) => a.seq - b.seq) : [], T = today(), li = (a, b) => `<div class="hli"><span>${a}</span><span>${b}</span></div>`;
  p.innerHTML = `<button type="button" class="btn sm hx" data-hx>Kapat</button><h2 id="hpt">${esc(custName(d))}</h2><p class="sub"><span class="mono">${esc(refNo(d))}</span> · ${esc(hatItems(d))}</p>
    ${hatLine(d)}<div class="hlabs">${STG.map(s => `<span>${s[2]}</span>`).join('')}</div>
    <div class="hsay${late || M.some(matLate) ? ' x' : ''}"><b>${esc(t)}</b>${esc(w)}</div>
    <p class="hgo"><a class="btn" href="#/kayit/${id}">Siparişin tamamını aç</a></p>
    ${stagePanel(d)}
    <h3>Malzeme</h3>${hatMat === undefined ? '<p class="sub">Yükleniyor…</p>' : M.length ? M.map(x => li(`<a href="#/alimlar/${x.id}">${esc(x.item_name)}</a>${x.qty ? ` <span class="sub">${fmtN(x.qty)} adet</span>` : ''}`, matLate(x) ? `<span class="late-txt">${days(x.expected_at, T)} gün gecikti</span>` : x.status === 'alindi' ? '<span class="green-txt">Geldi</span>' : esc(PUR_ST[x.status] || x.status) + (x.status === 'siparis_verildi' && x.expected_at ? ', ' + fmtD(x.expected_at) : ''))).join('') : '<p class="sub">Bu siparişe bağlı alım talebi yok.</p>'}
    <h3>Tarihler</h3>${li('Sipariş', fmtD(d.order_date))}${li('Müşterinin istediği', fmtD(d.requested_ship_date))}${li('Planlanan sevk', d.planned_ship_date ? fmtD(d.planned_ship_date) : '<span class="amber-txt">Girilmemiş</span>')}
    ${pay.length ? `<h3>Ödeme</h3>${pay.map(x => { const a = payAmt(x, d.amount_usd); return li(`${esc(x.note || 'Ödeme')} <span class="sub">${fmtD(x.due_date)}</span>`, `${a != null ? fmtUSD(a) : '—'} ${x.received_at ? '<span class="green-txt">Geldi</span>' : x.due_date && x.due_date < T ? '<span class="late-txt">Vadesi geçti</span>' : '<span class="sub">Bekleniyor</span>'}`); }).join('')}` : ''}`;
  q('[data-hx]', p).onclick = closeHat; if (had) q('[data-hx]', p).focus({ preventScroll:true });
  bindStagePanel(d, async () => { await hatAfter(); if (d.status !== 'production') return closeHat(); const y = p.scrollTop; document.activeElement?.blur?.(); fillHat(id); p.scrollTop = y; q('.hpeek [data-hx]')?.focus({ preventScroll:true }); });
}

// ---------------------------------------------------------------- YENİ GÖRÜNÜM
// Eski görünümün yanında durur: aynı veriyi okur, kayıtları mevcut sayfalar ve işlevlerle yazar (kendi yazma yolu yok).
// Kişi istediği an geri döner; seçim user_prefs 'yeni_gorunum' (false = eski), sayfa başına Görsel / Tablo seçimi 'yeni_tablo'.
const yeni = () => !!S.profile && !staffOnly() && !extOnly() && (S.prefs || {}).yeni_gorunum !== false;
const Y_PAGES = ['bugun', 'kayitlar/waiting', 'kayitlar/pipeline', 'support', 'rma', 'uygunsuzluk', 'bom', 'mekanik-stok', 'elektronik-stok', 'alimlar', 'tedarikciler', 'tahsilat', 'kayitlar/all', 'calisma-plani', 'kalite'];
// başka sayfadan süzgeçle gelen bağlantı (?siparis=, ?plan=) eski tabloda açılır: süzgeçler orada
const yQuery = () => location.hash.includes('?');
const yTablo = k => !!((S.prefs || {}).yeni_tablo || {})[k];
const yOn = k => yeni() && !yTablo(k);
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-yg],[data-yt]');
  if (!b) { const o = q('.y-acc[open]'); if (o && !o.contains(e.target)) o.open = false; return; }
  if (S._dirty) return toast('Bu sayfada kaydedilmemiş yazı var. Önce kaydedin ya da vazgeçin.', true);
  if (b.dataset.yg) { const on = b.dataset.yg === '1'; savePref('yeni_gorunum', on); toast(on ? 'Yeni görünüm açıldı' : 'Eski görünüme dönüldü'); }
  else { const [k, v] = b.dataset.yt.split(':'); savePref('yeni_tablo', { ...((S.prefs || {}).yeni_tablo || {}), [k]:v === '1' }); }
  if (b.dataset.yt && yQuery()) return void (location.hash = location.hash.split('?')[0]);
  route(); });
// menü: raporlar kendi bölümünde, 'Veri' Ayarlar olur; "Yeni …" sayfaları sekme değil sağda düğme
const Y_MOVE = { rapor:'Satış', gonderim:'Üretim', 'tahsilat-rapor':'Satış', 'rma-rapor':'Support', 'support-rapor':'Support', 'alim-rapor':'Alımlar', stajyerler:'Ekip' };
function yNav(nav, active){
  const G = nav.filter(g => g[0] !== 'Rapor').map(([g, ic, items]) => [g === 'Veri' ? 'Ayarlar' : g, g === 'Veri' ? 'gear' : g === 'Üretim' ? 'report' : ic, items.filter(n => n[0] && n[4] !== 'sub')]);
  (nav.find(g => g[0] === 'Rapor') || [0, 0, []])[2].forEach(n => { const t = G.find(g => g[0] === Y_MOVE[n[0]]) || G[G.length - 1]; t[2].push(n); });
  const on = n => (n[5] || n[0]) === active || (n[0] === 'bom' && /^bom/.test(active)), cur = G.find(g => g[2].some(on));
  const isNew = n => /(^|-)yeni$/.test(n[0]), hot = items => items.reduce((a, n) => a + (n[3] === 'hot' ? +n[2] || 0 : 0), 0);
  const link = (h, ic, t, o, c) => `<a href="#/${h}" class="${o ? 'on' : ''}"${o ? ' aria-current="page"' : ''}>${ic}<span>${t}</span>${c ? `<span class="count hot" aria-label="${c} iş dikkat istiyor">${c > 99 ? '99+' : c}</span>` : ''}</a>`;
  const rail = `<nav class="y-rail" aria-label="Bölümler">${link('bugun', ICON.home, 'Bugün', active === 'bugun', todayCount())}${G.map(g => link(g[2].find(n => !isNew(n))[0], ICON[g[1]] || '', g[0], g === cur, hot(g[2]))).join('')}</nav>`;
  const tb = yTablo(active) || yQuery(), h = location.hash.replace(/^#\/?/, '').split('?')[0] || 'bugun', sw = Y_PAGES.includes(active) && h === active ? `<div class="seg y-sw" role="group" aria-label="Sayfa biçimi">${[['0', 'Görsel'], ['1', active === 'bugun' ? 'Kutular' : 'Tablo']].map(([v, l]) => `<button type="button" data-yt="${active}:${v}" class="${tb === (v === '1') ? 'on' : ''}" aria-pressed="${tb === (v === '1')}">${l}</button>`).join('')}</div>` : '';
  const tabs = cur || sw ? `<div class="y-tabs noprint">${cur ? `<nav aria-label="${cur[0]} sayfaları">${cur[2].filter(n => !isNew(n)).map(n => `<a href="#/${n[0]}" class="${on(n) ? 'on' : ''}"${on(n) ? ' aria-current="page"' : ''}>${n[1]}${n[2] ? ` <span class="count${n[3] === 'hot' ? ' hot' : ''}">${n[2]}</span>` : ''}</a>`).join('')}</nav>` : '<span></span>'}${sw}${cur ? cur[2].filter(isNew).map(n => `<a class="btn sm" href="#/${n[0]}">+ ${n[1]}</a>`).join('') : ''}</div>` : '';
  return { rail, tabs };
}
const yAcc = () => `<details class="y-acc"><summary><span class="y-ini" aria-hidden="true">${esc((S.profile.full_name || S.profile.email || '?').split(' ').map(x => x[0]).slice(0, 2).join('').toLocaleUpperCase('tr'))}</span>Hesap</summary><div class="y-accb"><b>${esc(S.profile.full_name || S.profile.email)}</b><span class="sub">${esc(roleLabel(S.profile))}</span>${themeSwitch()}<button type="button" class="btn sm" data-yg="0">Eski görünüme dön</button>${realAdmin() ? '<a href="#/rol-onizleme">Rol önizleme</a>' : ''}<button class="linkbtn" id="lo">Çıkış</button></div></details>`;

// ortak parçalar
const yHead = (t, p, r = '') => `<div class="pagehead"><div><h1>${t}</h1><p class="lede">${p}</p></div>${r}</div>`;
const yStats = L => `<div class="y-sum">${L.map(([n, t, x]) => `<div><b class="${x ? 'late-txt' : ''}">${n}</b>${t}</div>`).join('')}</div>`;
// yatay çubuk: w dolu kısım %, mark kesikli sınır %, txt değer
const yBar = (w, txt, x, mark, tip) => `<span class="y-lvl${x ? ' x' : ''}"${tip ? ` title="${esc(tip)}"` : ''}><i style="width:${w}%"></i>${mark != null ? `<u style="left:${mark}%"></u>` : ''}<em style="left:${mark != null && mark > w ? mark : w}%">${txt}</em></span>`;
const yLineOf = (L, cur, x) => `<span class="hline${x ? ' late' : ''}" style="--n:${L.length}" role="img" aria-label="${L.map((l, i) => `${l}: ${i < cur ? 'Bitti' : i === cur ? 'Şu an burada' : 'Bekliyor'}`).join(', ')}">${L.map((l, i) => { const c = i < cur ? 'bitti' : i === cur ? 'devam' : 'bekliyor'; return `<i class="${i && i <= cur ? 'p' : ''}" title="${l}"><b class="hs-${c}">${c === 'bitti' ? '✓' : ''}</b></i>`; }).join('')}</span>`;
const yHd = (a, L, n, b, c) => `<div class="hrow hd"><span>${a}</span><span class="hhead" style="--n:${L.length}">${L.map((l, i) => `<span class="${n(i) ? '' : 'z'}"><b>${n(i)}</b>${l}</span>`).join('')}</span><span>${b}</span><span>${c}</span></div>`;
const yFlow = L => `<div class="y-flow">${L.map(([n, t, s, h]) => `<a href="${h}"><b>${n}</b><span>${t}</span><span class="sub">${s || '&nbsp;'}</span></a>`).join('')}</div>`;
const yWaitB = d => `<button type="button" class="${hatDue(d) < today() ? 'x' : d.status === 'waiting' ? 'w' : ''}" data-yo="${d.id}" title="${esc(custName(d))}\n${esc(hatItems(d))}\n${fmtD(hatDue(d))}" aria-label="${esc(refNo(d))} ${esc(custName(d))}, ${fmtD(hatDue(d))}">${esc(refNo(d).replace(/^.*?-(?=[^-]*\d)/, ''))}</button>`;
const yPanelBind = after => qa('[data-yo]').forEach(b => b.onclick = () => openHat(+b.dataset.yo, after));

// Bugün: eski sayfayla aynı işler (todaySections); acil olanlar üstte tek listede, yanında sevk haftaları
let yOpen = null;
const yHot = x => x.alert ? (x.count ?? x.rows.filter(r => r.hot).length) : 0;
const yDo = x => { const hot = yHot(x), n = x.count ?? x.rows.length, R = [...x.rows].sort((a, b) => !!b.hot - !!a.hot); return `<details class="y-do${hot ? ' hot' : ''}" data-ys="${x.id}"${yOpen === x.id ? ' open' : ''}><summary><i></i><span><b>${x.title}</b></span><span class="tcount${hot ? ' hot' : ''}">${n}</span></summary>
      ${x.foot ? `<p class="sub">${x.foot}</p>` : ''}<ul class="tlist">${R.slice(0, 6).map(r => `<li><a href="${r.href}"><span class="tm">${r.main}${r.sub ? `<span class="sub">${r.sub}</span>` : ''}</span><span class="tmeta">${r.meta}</span></a>${r.act || ''}</li>`).join('')}</ul><a class="tmore" href="${x.link}">${n > 6 ? `Tümünü aç (${n})` : 'Sayfayı aç'}</a></details>`; };
function yToday(){
  const secs = todaySections(), T = today(), name = (S.profile.full_name || S.profile.email || '').split(' ')[0], hotOf = yHot;
  const L = secs.filter(x => x.rows.length && x.id).sort((a, b) => (hotOf(b) > 0) - (hotOf(a) > 0)), hotN = secs.reduce((n, x) => n + hotOf(x), 0) + (S.unread || 0);
  const prod = S.deals.filter(d => d.status === 'production'), wait = S.deals.filter(d => d.status === 'waiting'), late = prod.filter(d => hatDue(d) && hatDue(d) < T), sent = S.deals.filter(d => d.status === 'shipped' && d.ship_date && d.ship_date >= addDays(T, -30));
  const due = canPay() ? (S.payments || []).filter(p => !p.received_at && p.due_date && (S.deals.find(d => d.id === p.deal_id) || { is_internal:true }).is_internal !== true) : [], od = due.filter(p => p.due_date < T).length;
  const w0 = addDays(T, -((new Date(T + 'T00:00:00').getDay() + 6) % 7)), all = [...prod, ...wait].filter(hatDue).sort(hatSort), lateAll = all.filter(d => hatDue(d) < T), W = [...Array(8)].map((_, i) => { const a = addDays(w0, i * 7), b = addDays(a, 7); return [a, all.filter(d => hatDue(d) >= T && hatDue(d) >= a && hatDue(d) < b)]; });
  const hot = L.filter(hotOf), rest = L.filter(x => !hotOf(x)); if (yOpen === null) yOpen = (hot[0] || {}).id || '';
  shell('bugun', yHead('Bugün', `${esc(name)} · ${new Date().toLocaleDateString('tr-TR', { weekday:'long', day:'numeric', month:'long' })} · ${hotN ? `<b class="late-txt">${hotN} iş dikkat istiyor</b>` : 'Acil bekleyen iş yok'}`, bellBtn()) + countBanner()
    + yFlow([[S.deals.filter(d => d.status === 'pipeline').length, 'Açık fırsat', '', '#/kayitlar/pipeline'], [wait.length, 'Üretim sırasında', '', '#/kayitlar/waiting'], [prod.length, 'Üretimde', late.length ? `<span class="late-txt">${late.length} geciken</span>` : 'Geciken yok', '#/uretim-pano'], [sent.length, 'Son 30 günde giden', '', '#/kayitlar/shipped'], ...(canPay() ? [[due.length, 'Beklenen ödeme', od ? `<span class="late-txt">${od} vadesi geçti</span>` : '', '#/tahsilat']] : [])])
    + `<div class="y-two"><section><h2>Önce bunlar</h2><div class="y-box">${hot.map(yDo).join('') || '<p class="tok">✓ Acil bekleyen iş yok.</p>'}</div>${rest.length ? `<h2 class="mt">Diğer işler</h2><div class="y-box">${rest.map(yDo).join('')}</div>` : ''}</section>
      <section><h2>Önümüzdeki 8 haftanın sevkleri</h2><div class="y-box y-wk"><div class="l0">${lateAll.map(yWaitB).join('')}<span>Geciken</span></div>${W.map(([a, D], i) => `<div>${D.map(yWaitB).join('')}<span>${i ? new Date(a + 'T00:00:00').toLocaleDateString('tr-TR', { day:'numeric', month:'short' }) : 'Bu hafta'}</span></div>`).join('')}</div>
      <div class="hleg"><span><b class="y-sq x"></b>Tarihi geçti</span><span><b class="y-sq"></b>Üretimde</span><span><b class="y-sq w"></b>Üretim sırasında</span><span>Her kutu bir sipariş, basınca açılır</span></div></section></div>`);
  bindBell(); bindDelay(); yPanelBind(viewToday);
  qa('[data-ys]').forEach(x => x.addEventListener('toggle', () => { if (x.open) yOpen = x.dataset.ys; else if (yOpen === x.dataset.ys) yOpen = ''; }));
}

// Takvim: Üretim panosunun üçüncü görünümü
function viewHatCal(){
  const T = today(), L = [...S.deals.filter(d => d.status === 'production').sort(hatSort), ...S.deals.filter(d => d.status === 'waiting').sort(hatSort)].filter(hatDue), st = d => d.order_date || d.lead_date || T;
  const a = Math.max(-150, Math.min(-14, ...L.map(d => days(T, st(d))))), z = Math.min(240, Math.max(30, ...L.map(d => days(T, hatDue(d))))) + 8, X = n => Math.min(100, Math.max(0, (n - a) / (z - a) * 100)), M = [];
  for (let d = new Date(addDays(T, a).slice(0, 8) + '01T00:00:00'); days(T, ymd(d)) < z; d.setMonth(d.getMonth() + 1)) { const n = days(T, ymd(d)); if (n >= a) M.push([X(n), d.toLocaleDateString('tr-TR', { month:'long' })]); }
  const grid = M.map(m => `<u style="left:${m[0]}%"></u>`).join('') + `<s style="left:${X(0)}%"></s>`;
  shell('uretim-pano', yHead('Üretim panosu', 'Sipariş tarihinden sevk tarihine kadar her sipariş. Koyu kısım biten aşamaların oranı.') + `<div class="toolbar noprint">${boardTabs()}</div>
    <div class="y-box y-gan"><div><div class="y-gr hd"><span>Sipariş</span><span class="y-gt">${grid}${M.filter(m => Math.abs(m[0] - X(0)) > 6).map(m => `<em style="left:${m[0]}%">${m[1]}</em>`).join('')}<em class="now" style="left:${X(0)}%">Bugün</em></span></div>
    ${L.map(d => { const s = X(days(T, st(d))), n = days(T, hatDue(d)), e = X(n), done = STG.filter(([k]) => stgDone(stOf(d.id, k))).length, r = d.requested_ship_date;
      return `<button type="button" class="y-gr" data-yo="${d.id}" title="${esc(hatItems(d))}\nİstenen ${fmtD(r)}${d.planned_ship_date ? ' · Plan ' + fmtD(d.planned_ship_date) : ''}\n${done}/6 aşama bitti"><span class="hname"><b>${esc(custName(d))}</b><span class="sub mono">${esc(refNo(d))}</span></span><span class="y-gt">${grid}<i style="left:${s}%;width:${Math.max(1, e - s)}%"><i style="width:${done / 6 * 100}%"></i></i>${n < 0 ? `<i class="gx" style="left:${e}%;width:${X(0) - e}%"></i>` : ''}${r ? `<b style="left:${X(days(T, r))}%"></b>` : ''}</span></button>`; }).join('') || '<p class="tok">Tarihi olan sipariş yok.</p>'}</div></div>
    <div class="hleg"><span><b class="y-sq"></b>Biten aşamalar</span><span><b class="y-sq w"></b>Kalan iş</span><span><b class="y-sq g"></b>Gecikme</span><span><b class="y-dia"></b>Müşterinin istediği tarih</span></div>`);
  boardBind(); yPanelBind(viewBoard);
}

// BOM'a göre mevcut stokla kaç adet çıkar ve ilk hangi parça biter (hesap: bomBuildable)
async function yBuild(){
  const { data, error } = await sb.from('v_bom_lines').select('bom_id,name,item_name,qty_per,stock_qty,alt_group').range(0, 9999); if (error) return null;
  const by = {}, M = {}; (data || []).forEach(l => (by[l.bom_id] ||= []).push(l));
  Object.entries(by).forEach(([id, ls]) => { const c = l => Math.floor(+l.stock_qty / (+l.qty_per || 1)), alt = {}, A = []; ls.filter(l => l.stock_qty != null).forEach(l => { if (!l.alt_group) A.push(l); else if (!alt[l.alt_group] || c(l) > c(alt[l.alt_group])) alt[l.alt_group] = l; });
    const w = [...A, ...Object.values(alt)].sort((x, y) => c(x) - c(y)), n = bomBuildable(ls); M[id] = { n, part:w[0] ? w[0].name || w[0].item_name || '' : '', lines:ls.length, zero:w.filter(l => c(l) <= 0).length }; });
  return M;
}
const yBomOf = code => (S.boms || []).filter(b => b.kind === 'product' && b.product_code === code).sort((a, b) => (b.status === 'aktif') - (a.status === 'aktif'))[0];

// Bekleyen siparişler: üretime alınabilir mi?
async function yWait(){
  const h = location.hash, L = S.deals.filter(d => d.status === 'waiting').sort(hatSort), [mat, B] = await Promise.all([loadHatMat(L.map(d => d.id)), yBuild(), loadStages(), loadStock()]); if (location.hash !== h) return; hatMat = mat;
  const chk = d => { const pp = (S.payments || []).filter(p => p.deal_id === d.id).sort((a, b) => a.seq - b.seq)[0], M = mat && mat[d.id] || [], o = matOpen(d), miss = Object.entries(d.items || {}).map(([k, n]) => { const b = yBomOf(k), x = b && B && B[b.id]; return x && x.n != null ? x.n < n ? x.part : 0 : null; });
    return [...(canPay() ? [['İlk ödeme', pp ? !!pp.received_at : null, pp ? pp.received_at ? 'Geldi' : `Bekleniyor, ${fmtD(pp.due_date)}` : 'Ödeme planı yok']] : []), ['Alımlar', mat === null ? null : M.length ? !o.length : null, mat === null ? 'Okunamadı' : M.length ? o.length ? `${o.length} parça bekleniyor` : 'Hepsi geldi' : 'Bağlı talep yok'],
      ['Stok', miss.some(x => x) ? false : miss.length && miss.every(x => x === 0) ? true : null, miss.some(x => x) ? 'Eksik: ' + [...new Set(miss.filter(x => x))].join(', ') : miss.length && miss.every(x => x === 0) ? 'Yeterli' : 'BOM bilgisi eksik']]; };
  const C = new Map(L.map(d => [d.id, chk(d)])), bad = L.filter(d => C.get(d.id).some(x => x[1] === false)), ok = L.filter(d => C.get(d.id).every(x => x[1]));
  shell('kayitlar/waiting', yHead('Bekleyen siparişler', 'Üretime almadan önce bakılacaklar tek satırda.') + yStats([[L.length, 'Bekleyen sipariş'], [ok.length, 'Hazır görünen'], [bad.length, 'Eksiği olan'], [L.length - ok.length - bad.length, 'Bilgisi eksik']])
    + `<div class="y-box">${L.map(d => `<div class="y-rd" style="--n:${C.get(d.id).length}"><button type="button" class="hname y-lnk" data-yo="${d.id}"><b>${esc(custName(d))}</b><span class="sub"><span class="mono">${esc(refNo(d))}</span> · ${esc(hatItems(d))}</span></button>${C.get(d.id).map(x => `<span class="y-ck"><b class="hs-${x[1] == null ? 'gerekmiyor' : x[1] ? 'bitti' : 'x'}">${x[1] ? '✓' : x[1] === false ? '!' : ''}</b><span><b>${x[0]}</b><span class="sub">${esc(x[2])}</span></span></span>`).join('')}<span class="hship">${hatShip(d)}</span>${can('sales', 'orders', 'admin') ? `<a class="btn sm" href="#/kayit/${d.id}">Üretime al…</a>` : `<a class="btn sm" href="#/kayit/${d.id}">Aç</a>`}</div>`).join('') || '<p class="tok">✓ Bekleyen sipariş yok.</p>'}</div>
    <div class="hleg"><span><b class="hs-bitti">✓</b>Tamam</span><span><b class="hs-x">!</b>Eksik</span><span><b class="hs-gerekmiyor"></b>Bilgi yok</span><span>Stok, her siparişe ayrı bakar; ortak parçayı iki kez sayabilir.</span></div>`);
  yPanelBind(() => viewList('waiting'));
}
// Açık fırsatlar: aşama sütunları, tutar çubuğu
function yPipe(){
  const T = today(), L = S.deals.filter(d => d.status === 'pipeline'), mx = Math.max(1, ...L.map(d => +d.amount_usd || 0)), sum = A => A.reduce((n, d) => n + (+d.amount_usd || 0), 0), old = L.filter(d => d.expected_po_date && d.expected_po_date < T), K = ['qualify', 'advance', 'closing'];
  shell('kayitlar/pipeline', yHead('Açık fırsatlar', 'Kapanışa yaklaşan sağda. Çubuk, tutarın en büyük fırsata oranı.') + yStats([[fmtUSD(sum(L)), 'Toplam'], [fmtUSD(sum(L.filter(d => d.stage === 'closing'))), 'Kapanışta'], [old.length, 'Beklenen tarihi geçen', old.length], [L.filter(d => !d.expected_po_date).length, 'Beklenen tarihi boş']])
    + `<div class="y-kan">${K.map(k => { const A = L.filter(d => d.stage === k || (k === 'qualify' && !K.includes(d.stage))).sort((a, b) => (a.expected_po_date || '9999').localeCompare(b.expected_po_date || '9999')); return `<section class="bcol"><header><h2>${STAGES[k].replace(/^\d · /, '')}</h2><span class="sub">${A.length} · ${fmtUSD(sum(A))}</span></header>${A.map(d => { const x = d.expected_po_date && d.expected_po_date < T; return `<a class="bcard${x ? ' late' : ''}" href="#/kayit/${d.id}"><span class="hname"><b>${esc(custName(d))}</b><span class="sub">${esc(hatItems(d))}</span></span><span class="y-amt"><i style="width:${(+d.amount_usd || 0) / mx * 100}%"></i></span><span class="y-2"><b>${fmtUSD(d.amount_usd)}</b>${x ? `<span class="late-txt">${days(d.expected_po_date, T)} gün geçti</span>` : d.expected_po_date ? fmtD(d.expected_po_date) : '<span class="amber-txt">Tarih yok</span>'}</span></a>`; }).join('') || '<p class="tok">Bu aşamada fırsat yok.</p>'}</section>`; }).join('')}</div>`);
}
// Support: sıra kimde, kaç gündür
const ySup = { f:'support' };
async function ySupport(){
  const h = location.hash; if (!S.tickets) await loadSupport(); await people(); if (location.hash !== h) return;
  const me = S.profile.id, A = (S.tickets || []).filter(t => ySup.f === 'all' || (ySup.f === 'me' ? t.assignee === me || (t.watchers || []).includes(me) : t.category === 'support')), w = t => Math.max(0, daysSince(t.status === 'customer' ? t.last_outbound_at || t.last_activity_at : t.last_inbound_at || t.opened_at) || 0), g = (...s) => A.filter(t => s.includes(t.status)).sort((a, b) => w(b) - w(a)), O = g('new', 'ours'), C = g('customer');
  const row = t => { const n = w(t), lim = t.status === 'customer' ? 7 : 2, x = n >= lim; return `<a class="y-sr" href="#/support/${t.id}"><span class="hname"><b>${t.priority === 'high' ? '<span class="late-txt">Acil</span> ' : ''}${esc(t.subject)}</b><span class="sub"><span class="mono">${esc(tCode(t))}</span> · ${esc(t.organization || t.customer_name || 'Müşteri belirsiz')}${t.product ? ' · ' + esc(prodName(t.product)) : ''}</span></span>${yBar(Math.min(n, 14) / 14 * 78, n ? n + ' gün' : 'Bugün', x, lim / 14 * 78)}<span>${x ? `<span class="${t.status === 'customer' ? 'amber-txt' : 'late-txt'}">${t.status === 'customer' ? 'Takip maili zamanı' : 'Cevap gecikti'}</span>` : t.status === 'customer' ? 'Müşteriden bekleniyor' : t.status === 'new' ? 'Yeni' : 'Cevap yazılacak'}<span class="sub">${esc(personName(t.assignee) || 'Sorumlu seçilmedi')}</span></span></a>`; };
  shell('support', yHead('Support', 'Cevap sırası kimde ve kaç gündür bekliyor. En uzun bekleyen üstte.') + `<div class="toolbar noprint"><div class="seg">${[['support', 'Teknik destek'], ['me', 'Bana atanan'], ['all', 'Bütün konular']].map(([k, l]) => `<button type="button" data-yf="${k}" class="${ySup.f === k ? 'on' : ''}" aria-pressed="${ySup.f === k}">${l}</button>`).join('')}</div></div>${S.supErr ? `<div class="empty">${esc(S.supErr)}</div>` : ''}
    <div class="y-box"><div class="hgrp">Sıra bizde: ${O.length}</div>${O.map(row).join('') || '<p class="tok">✓ Cevap bekleyen konu yok.</p>'}<div class="hgrp">Müşteriden bekleniyor: ${C.length}</div>${C.map(row).join('') || '<p class="tok">Müşteride bekleyen konu yok.</p>'}</div>
    <div class="hleg"><span><b class="y-dash"></b>Sınır: bizde 2 gün, müşteride 7 gün</span><span>Çubuk 14 günde dolar</span><span>Kapanan konular ve arama Tablo görünümünde</span></div>`);
  qa('[data-yf]').forEach(b => b.onclick = () => { ySup.f = b.dataset.yf; ySupport(); });
}
// RMA: tamir adımları
const Y_RMA = [['requested', 'Talep'], ['in_transit', 'Yolda'], ['received', 'Geldi'], ['diagnosis', 'Teşhis'], ['quote', 'Onay'], ['repair', 'Tamir'], ['test', 'Test'], ['shipped_back', 'Geri gitti']];
async function yRma(){
  const h = location.hash; await loadRma(); if (location.hash !== h) return;
  const T = today(), N = Y_RMA.map(x => x[1]), at = r => r.status === 'approved' ? 0 : Y_RMA.findIndex(x => x[0] === r.status), A = (S.rmas || []).filter(rmaOpen).sort((a, b) => rmaLate(b) - rmaLate(a) || (a.requested_at || '').localeCompare(b.requested_at || ''));
  shell('rma', yHead('RMA', 'Açık kayıtlar. Halka, ürünün şu an hangi adımda olduğunu gösterir.') + (S.rmaErr ? `<div class="empty">${esc(S.rmaErr)}</div>` : '') + `<div id="hat"><div class="hat">${yHd('Müşteri', N, i => A.filter(r => at(r) === i).length, 'Süre', 'Arıza')}${A.map(r => `<a class="hrow" href="#/rma/${r.id}"><span class="hname"><b>${esc(r.customer || r.customer_name || '—')}</b><span class="sub"><span class="mono">${esc(r.code)}</span>${r.product ? ' · ' + esc(prodName(r.product)) : ''}</span></span>${yLineOf(N, at(r), rmaLate(r))}<span class="hship">${r.shipped_back_at ? `Geri gönderildi<span class="sub">${fmtD(r.shipped_back_at)}</span>` : r.estimated_ready_at ? `${rmaLate(r) ? `<span class="late-txt">${days(r.estimated_ready_at, T)} gün gecikti</span>` : r.estimated_ready_at < T ? 'Tahmin tarihi geçti' : `${days(T, r.estimated_ready_at)} gün kaldı`}<span class="sub">Tahmin ${fmtD(r.estimated_ready_at)}</span>` : `${r.requested_at ? days(r.requested_at, T) + ' gündür açık' : ''}<span class="sub">Tahmin girilmemiş</span>`}</span><span class="hmat" title="${esc(r.failed_component || r.fault_reported || '')}">${esc(r.failed_component || r.fault_reported || '')}</span></a>`).join('') || '<p class="tok">✓ Açık RMA yok.</p>'}</div></div>
    <div class="hleg"><span><b class="hs-bitti">✓</b>Geçti</span><span><b class="hs-devam"></b>Şu an burada</span><span>Kapanan, taslak ve iptal kayıtlar Tablo görünümünde</span></div>`);
}
// Uygunsuzluklar: kapanışa giden adımlar
const Y_NCR = [['acik', 'Açık'], ['inceleme', 'İnceleme'], ['aksiyon', 'Faaliyet'], ['dogrulama', 'Doğrulama'], ['kapali', 'Kapandı']];
async function yNcr(){
  const h = location.hash, { data, error } = await fetchAll(() => sb.from('ncr').select('*').order('id', { ascending:false })); if (location.hash !== h) return;
  const T = today(), N = Y_NCR.map(x => x[1]), R = data || [], late = n => NCR_OPEN.includes(n.status) && n.action_due && !n.action_done_at && n.action_due < T, A = R.filter(n => NCR_OPEN.includes(n.status)).sort((a, b) => late(b) - late(a) || (a.opened_at || '').localeCompare(b.opened_at || '')), Z = R.filter(n => !NCR_OPEN.includes(n.status)).slice(0, 15); S.ncrOpen = A.length;
  shell('uygunsuzluk', yHead('Uygunsuzluklar', 'Halka, kaydın hangi adımda beklediğini gösterir.', '<a class="btn primary" href="#/uygunsuzluk-yeni">Yeni kayıt</a>') + (error ? `<div class="empty">${esc(dbErr(error))}</div>` : `<div id="hat"><div class="hat">${yHd('Kayıt', N, i => R.filter(n => n.status === Y_NCR[i][0]).length, 'Termin', 'Sorumlu')}${A.map(n => `<a class="hrow" href="#/uygunsuzluk/${n.id}"><span class="hname"><b>${esc(n.title)}</b><span class="sub"><span class="mono">${esc(n.no)}</span>${n.severity ? ' · ' + esc(NCR_SEV[n.severity] || n.severity) : ''}</span></span>${yLineOf(N, Y_NCR.findIndex(x => x[0] === n.status), late(n))}<span class="hship">${late(n) ? `<span class="late-txt">${days(n.action_due, T)} gün gecikti</span>` : n.action_due ? fmtD(n.action_due) : '<span class="amber-txt">Termin yok</span>'}<span class="sub">${n.opened_at ? days(n.opened_at.slice(0, 10), T) + ' gündür açık' : ''}</span></span><span class="hmat">${esc(n.responsible || 'Seçilmedi')}</span></a>`).join('') || '<p class="tok">✓ Açık uygunsuzluk yok.</p>'}</div></div>
    ${Z.length ? `<h2 class="mt">Kapanan ve iptal edilen</h2><div class="y-box">${Z.map(n => `<a class="y-ln" href="#/uygunsuzluk/${n.id}"><span class="hname"><b>${esc(n.title)}</b></span><span class="mono">${esc(n.no)}</span><span class="sub">${esc(NCR_ST[n.status] || n.status)}${n.closed_at ? ', ' + fmtD(n.closed_at.slice(0, 10)) : ''}</span></a>`).join('')}</div>` : ''}`));
}
// BOM: mevcut stokla ne üretebiliriz
async function yBom(){
  const h = location.hash, [, B] = await Promise.all([loadStock(true), yBuild()]); if (location.hash !== h) return;
  const need = c => S.deals.filter(d => d.status === 'waiting').reduce((n, d) => n + (+(d.items || {})[c] || 0), 0), MX = 20, W = n => Math.min(n, MX) / MX * 80;
  const row = b => { const x = (B || {})[b.id], nd = b.kind === 'product' && b.product_code ? need(b.product_code) : 0, n = x ? x.n : null, sh = n != null && nd > n;
    return `<a class="y-sr" href="#/bom/${b.id}"><span class="hname"><b>${esc(b.name)}</b><span class="sub">${nd ? `Bekleyen siparişlerde ${fmtN(nd)} adet` : b.kind === 'product' ? 'Bekleyen sipariş yok' : (x ? x.lines : 0) + ' kalem'}</span></span>${n == null ? '<span class="sub">Hesaplanamıyor</span>' : yBar(W(n), `${fmtQ(n)} adet`, sh || !n, nd ? W(nd) : null)}<span>${n == null ? `<span class="sub">${x && x.lines ? 'Stok bilgisi yok' : 'BOM kalemi girilmemiş'}</span>` : `${sh ? `<span class="late-txt">${fmtN(nd - n)} adet için parça eksik</span>` : n ? '<span class="green-txt">Yapılabilir</span>' : `<span class="amber-txt">Şu an yapılamaz${x.zero > 1 ? `, ${x.zero} parça eksik` : ''}</span>`}<span class="sub">${n ? 'İlk biten' : 'Eksik'}: ${esc(x.part)}</span>`}</span></a>`; };
  const val = b => { const x = (B || {})[b.id]; return x && x.n != null ? x.n : 1e9; }, grp = (k, t) => { const L = (S.boms || []).filter(b => b.kind === k && b.status !== 'iptal').sort((a, b) => val(a) - val(b) || a.name.localeCompare(b.name, 'tr')); return L.length ? `<h2 class="mt">${t}</h2><div class="y-box">${L.map(row).join('')}</div>` : ''; };
  shell('bom', yHead('Ne üretebiliriz?', 'Eldeki parçayla her üründen kaç adet çıkar ve ilk hangi parça biter.', canStock() ? '<a class="btn primary" href="#/bom-yeni">Yeni proje BOM\'u</a>' : '') + (B ? '' : '<div class="empty">BOM kalemleri okunamadı.</div>') + grp('product', 'Ürünler') + grp('project', 'Proje BOM\'ları') + grp('pcb', 'PCB dizgi listeleri')
    + '<div class="hleg"><span><b class="y-dash"></b>Bekleyen siparişlerin ihtiyacı</span><span>Çubuk 20 adette dolar. Ortak parçalar her üründe ayrı sayılır.</span></div>');
}
// Stok: alt sınıra göre seviye
const yStk = { m:{ q:'', f:'low' }, e:{ q:'', f:'low' } };
async function yStock(g){
  g = g === 'e' ? 'e' : 'm'; const h = location.hash, G = STK_GRP[g], st = yStk[g]; await loadStock(true); if (location.hash !== h) return;
  const all = (S.items || []).filter(i => grpOfCat(i.category) === g), low = all.filter(lowStock), r = i => +i.min_qty > 0 ? +i.qty / +i.min_qty : +i.qty > 0 ? 9 : -1;
  shell(G.key, yHead(G.title, 'Kesikli çizgi alt sınır. En kritik parça en üstte.', canStock() ? `<a class="btn" href="#/${G.upd}">Sayım / giriş-çıkış</a>` : '') + yStats([[low.length, 'Kritik ya da biten parça', low.length], [all.filter(i => i.qty != null && +i.qty <= 0).length, 'Stokta hiç yok'], [all.length, 'Toplam parça']])
    + `<div class="toolbar noprint"><input type="search" id="ysq" value="${esc(st.q)}" placeholder="Parça adı, kod ya da raf" aria-label="Parça ara"><div class="seg">${[['low', 'Kritik'], ['all', 'Hepsi']].map(([k, l]) => `<button type="button" data-yf="${k}" class="${st.f === k ? 'on' : ''}" aria-pressed="${st.f === k}">${l}</button>`).join('')}</div><span class="sub" id="ysn"></span></div><div class="y-box" id="ysl"></div><div class="hleg"><span><b class="y-dash"></b>Alt sınır</span><span>Çubuk, alt sınırın üç katında dolar</span></div>`);
  const draw = () => { const w = gsFold(st.q).split(/\s+/).filter(Boolean), L = (st.f === 'low' && !w.length ? low : all).filter(i => { const s = gsFold([i.name, i.code, i.location].join(' ')); return w.every(x => s.includes(x)); }).sort((a, b) => r(a) - r(b) || a.name.localeCompare(b.name, 'tr')), M = L.slice(0, 80);
    q('#ysn').textContent = L.length > M.length ? `${L.length} parçadan ilk ${M.length} tanesi` : `${L.length} parça`;
    q('#ysl').innerHTML = M.map(i => { const m = +i.min_qty || 0, n = i.qty == null ? null : +i.qty, x = lowStock(i); return `<div class="y-sr"><a class="hname" href="#/stok/${i.id}"><b>${esc(i.name)}</b><span class="sub">${esc([i.code, i.location && 'Raf ' + i.location].filter(Boolean).join(' · '))}</span></a>${n == null ? '<span class="sub">Miktar girilmemiş</span>' : yBar(m ? Math.min(Math.max(n, 0) / m / 3, 1) * 78 : n > 0 ? 78 : 0, `${fmtQ(n)} ${esc(i.unit || '')}`, x, m ? 26 : null)}<span class="y-act">${x ? `<span class="late-txt">${m > n ? `${fmtQ(m - n)} eksik` : 'Bitti'}</span><a href="#/alim-yeni/i${i.id}">Alım talebi aç</a>` : `<span class="sub">${m ? 'Alt sınır ' + fmtQ(m) : 'Alt sınır yok'}</span>`}</span></div>`; }).join('') || `<p class="tok">${w.length ? 'Eşleşen parça yok.' : '✓ Kritik parça yok.'}</p>`; };
  draw(); q('#ysq').oninput = e => { st.q = e.target.value; draw(); }; qa('[data-yf]').forEach(b => b.onclick = () => { st.f = b.dataset.yf; qa('[data-yf]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); draw(); });
}

// ---- yeni görünüm, ikinci grup: Talepler, Tedarikçiler, Tahsilat, Tüm kayıtlar, Yoklama, Kalite panosu
const Y_PUR = [['talep', 'Talep'], ['onaylandi', 'Onaylandı'], ['proforma', 'Proforma alındı'], ['eft_bekliyor', 'EFT bekliyor'], ['siparis_verildi', 'Yolda']];
const yPurS = { st:'', f:'', q:'' };
async function yPur(){
  const h = location.hash, [r, l] = await Promise.all([fetchAll(() => sb.from('purchases').select('*').in('status', PUR_OPEN).order('requested_at', { ascending:false, nullsFirst:false }).order('id', { ascending:false })), fetchAll(() => sb.rpc('purchase_deal_info')), loadStock()]); if (location.hash !== h) return;
  const T = today(), me = S.profile.id, s = yPurS, all = r.data || [], P = all.filter(p => p.kind !== 'kontrol'), PD = {}, late = p => p.status === 'siparis_verildi' && p.expected_at && p.expected_at < T, at = p => Y_PUR.findIndex(x => x[0] === p.status); (l.data || []).forEach(x => (PD[x.purchase_id] ||= []).push(x));
  const nk = all.length - P.length;
  shell('alimlar', yHead('Talepler', 'Talep soldan sağa ilerler. Bir adıma basınca yalnız o adım kalır.') + (r.error ? `<div class="empty">${esc(dbErr(r.error))}</div>` : `<div class="y-steps" id="yps"></div>
    <div class="toolbar noprint"><input type="search" id="ypq" value="${esc(s.q)}" placeholder="Ürün, tedarikçi, sipariş ya da kişi" aria-label="Talep ara"><div class="seg">${[['', 'Hepsi'], ['acil', 'Acil'], ['me', 'Taleplerim'], ['late', 'Termini geçen']].map(([k, t]) => `<button type="button" data-yf="${k}" class="${s.f === k ? 'on' : ''}" aria-pressed="${s.f === k}">${t}</button>`).join('')}</div><span class="sub" id="ypn"></span></div>
    <div class="y-box" id="ypl"></div><div class="hleg">${nk ? `<span>Kontrol listesinde ${nk} konu var, Tablo görünümünde</span>` : ''}<span>Teslim alınan, reddedilen ve eski talepler Tablo görünümünde</span></div>`)); if (r.error) return;
  const draw = () => {
    const w = gsFold(s.q).split(/\s+/).filter(Boolean), A = P.filter(p => (!s.f || (s.f === 'acil' ? p.urgency === 'acil' : s.f === 'late' ? late(p) : p.created_by === me || p.requester === me)) && (x => w.every(y => x.includes(y)))(gsFold([p.item_name, supName(p.supplier_id), p.supplier_text, p.requester_name, p.project, ...(PD[p.id] || []).map(d => d.ref_no + ' ' + (d.customer || ''))].join(' '))));
    const L = A.filter(p => !s.st || p.status === s.st).sort((a, b) => late(b) - late(a) || (b.urgency === 'acil') - (a.urgency === 'acil') || (a.status === 'siparis_verildi' && b.status === 'siparis_verildi' ? (a.expected_at || '9999').localeCompare(b.expected_at || '9999') : at(a) - at(b)) || (a.requested_at || '').localeCompare(b.requested_at || ''));
    q('#yps').innerHTML = Y_PUR.map(([k, t]) => { const X = A.filter(p => p.status === k), n = X.filter(late).length; return `<button type="button" data-ys1="${k}" aria-pressed="${s.st === k}"><b>${X.length}</b><span>${t}</span><span class="sub">${n ? `<span class="late-txt">${n} termini geçti</span>` : '&nbsp;'}</span></button>`; }).join('');
    q('#ypn').textContent = `${L.length} talep`;
    q('#ypl').innerHTML = L.map(p => { const i = at(p), x = late(p), age = p.requested_at ? days(p.requested_at, T) : null; return `<div class="y-pr" data-pid="${p.id}"><a class="hname" href="#/alimlar/${p.id}"><b>${p.urgency === 'acil' ? '<span class="late-txt">Acil</span> ' : ''}${esc(p.item_name)}</b><span class="sub">${esc([p.qty == null ? '' : fmtQ(p.qty) + ' adet', supName(p.supplier_id) || p.supplier_text || 'Tedarikçi yok', p.requester_name].filter(Boolean).join(' · '))}</span></a>
      <span class="y-chips">${(PD[p.id] || []).map(d => S.deals.some(z => z.id === d.deal_id) ? `<a class="mono" href="#/kayit/${d.deal_id}" title="${esc(d.customer || '')}">${esc(d.ref_no)}</a>` : `<span class="mono">${esc(d.ref_no)}</span>`).join('') || '<span class="sub">Siparişe bağlı değil</span>'}</span>
      <span><span class="y-mini" role="img" aria-label="${Y_PUR[i][1]}, 5 adımdan ${i + 1}.">${Y_PUR.map((_, j) => `<i class="${j < i ? 'f' : j === i ? x ? 'x' : 'c' : ''}"></i>`).join('')}</span><span class="sub">${x ? `<span class="late-txt">${days(p.expected_at, T)} gün gecikti</span>` : p.status === 'siparis_verildi' && p.expected_at ? 'Termin ' + fmtD(p.expected_at) : age == null ? '' : age ? age + ' gündür açık' : 'Bugün açıldı'}</span></span>
      <span class="num">${fmtMoney(p.total, p.currency)}</span>
      <span>${canPurchase() ? `<select class="pstq pu-${p.status}" aria-label="Durum: ${esc(p.item_name)}">${PUR_OPEN.map(k => `<option value="${k}" ${k === p.status ? 'selected' : ''}>${PUR_ST[k]}</option>`).join('')}</select><div class="pstqc" hidden></div>${p.status === 'siparis_verildi' ? `<a class="y-sm" href="#/alimlar/${p.id}">Teslim al…</a>` : ''}` : purPill(p.status)}</span></div>`; }).join('') || '<p class="tok">Bu seçime uyan talep yok.</p>';
    purStatusBind(qa('#ypl .pstq'), id => P.find(x => x.id === id), draw);
    qa('[data-ys1]').forEach(b => b.onclick = () => { s.st = s.st === b.dataset.ys1 ? '' : b.dataset.ys1; draw(); q(`[data-ys1="${b.dataset.ys1}"]`).focus(); });
  };
  draw(); q('#ypq').oninput = e => { s.q = e.target.value; draw(); };
  qa('[data-yf]').forEach(b => b.onclick = () => { s.f = b.dataset.yf; qa('[data-yf]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); draw(); });
}
// Tedarikçiler: son 12 ayda kimden kaç kalem alındı, onay durumu ne
const yTd = { f:'buy', q:'' };
async function yTed(){
  const h = location.hash, T = today(), since = addDays(T, -365), [sr, pr, K] = await Promise.all([fetchAll(() => sb.from('suppliers').select('*').order('id')), fetchAll(() => sb.from('purchases').select('id,supplier_id,status,expected_at').eq('kind', 'alim').neq('status', 'reddedildi').gte('requested_at', since).order('id')), supKarne().catch(() => ({}))]); if (location.hash !== h) return;
  const A = sr.data || [], P = pr.data || [], n = {}, op = {}, lt = {}; P.forEach(p => { if (!p.supplier_id) return; n[p.supplier_id] = (n[p.supplier_id] || 0) + 1; if (PUR_OPEN.includes(p.status)) op[p.supplier_id] = (op[p.supplier_id] || 0) + 1; if (p.status === 'siparis_verildi' && p.expected_at && p.expected_at < T) lt[p.supplier_id] = (lt[p.supplier_id] || 0) + 1; });
  const buy = A.filter(s => n[s.id]), un = buy.filter(s => !s.approval), mx = Math.max(1, ...Object.values(n)), ed = canPurchase(), free = P.filter(p => !p.supplier_id).length, s = yTd;
  shell('tedarikciler', yHead('Tedarikçiler', 'Son 12 ayda en çok alım yapılan firma üstte. Çubuk, alım kalemi sayısıdır.', ed ? '<a class="btn primary" href="#/tedarikciler/yeni">Yeni tedarikçi</a>' : '') + (sr.error ? `<div class="empty">${esc(dbErr(sr.error))}</div>` : yStats([[buy.length, '12 ayda alım yapılan firma'], [un.length, 'Bunlardan değerlendirilmemiş'], [free, 'Firması seçilmemiş alım'], [A.length, 'Kayıtlı firma']])
    + `<div class="toolbar noprint"><input type="search" id="ytq" value="${esc(s.q)}" placeholder="Firma, kişi ya da aldığımız parça" aria-label="Tedarikçi ara"><div class="seg">${[['buy', 'Alım yapılan'], ['un', 'Değerlendirilmemiş'], ['ok', 'Onaylı, şartlı'], ['all', 'Hepsi']].map(([k, t]) => `<button type="button" data-yf="${k}" class="${s.f === k ? 'on' : ''}" aria-pressed="${s.f === k}">${t}</button>`).join('')}</div><span class="sub" id="ytn"></span></div><div class="y-box" id="ytl"></div><div class="hleg"><span>Grup, onay, tür ve belge süzgeçleri Tablo görünümünde</span></div>`)); if (sr.error) return;
  const draw = () => { const w = gsFold(s.q).split(/\s+/).filter(Boolean), base = w.length ? A : s.f === 'buy' ? buy : s.f === 'un' ? un : s.f === 'ok' ? A.filter(x => ['onayli', 'sartli'].includes(x.approval)) : A, L = base.filter(x => { const t = gsFold([x.name, x.contacts, x.parts, x.products].join(' ')); return w.every(y => t.includes(y)); }).sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0) || a.name.localeCompare(b.name, 'tr')), M = L.slice(0, 60);
    q('#ytn').textContent = L.length > M.length ? `${L.length} firmadan ilk ${M.length} tanesi` : `${L.length} firma`;
    q('#ytl').innerHTML = M.map(x => `<a class="y-sr" href="#/tedarikciler/${x.id}"><span class="hname"><b>${esc(x.name)}</b><span class="sub">${esc(x.parts || SUP_GRP[x.grp] || 'Parça bilgisi yok')}</span></span>${n[x.id] ? yBar(n[x.id] / mx * 80, `${n[x.id]} kalem`, x.blacklisted) : '<span class="sub">12 ayda alım yok</span>'}<span>${x.blacklisted ? '<span class="late-txt">Kara listede</span>' : x.approval ? `<span class="${x.approval === 'onayli' ? 'green-txt' : x.approval === 'onaysiz' ? 'late-txt' : 'amber-txt'}">${SUP_APP[x.approval] || esc(x.approval)}</span>` : '<span class="sub y-in">Değerlendirilmedi</span>'}<span class="sub">${[op[x.id] ? op[x.id] + ' açık alım' : '', lt[x.id] ? `<span class="late-txt">${lt[x.id]} termini geçti</span>` : '', esc(karneTxt(K[x.id]))].filter(Boolean).join(' · ')}</span></span></a>`).join('') || '<p class="tok">Eşleşen firma yok.</p>'; };
  draw(); q('#ytq').oninput = e => { s.q = e.target.value; draw(); };
  qa('[data-yf]').forEach(b => b.onclick = () => { s.f = b.dataset.yf; qa('[data-yf]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); draw(); });
}
// Tahsilat: hangi hafta ne kadar; "Geldi" eski sayfayla aynı işlevi kullanır (payMark)
async function yCollect(){
  const h = location.hash, { data, error } = await sb.rpc('deal_payment_report'); if (location.hash !== h) return;
  if (error) return shell('tahsilat', yHead('Tahsilat', '') + `<div class="empty">${esc(dbErr(error))}</div>`);
  const T = today(), all = (data || []).filter(r => ['production', 'shipped'].includes(r.status) && !r.is_internal), O = all.filter(r => !r.received_at).sort((a, b) => (a.due_date || '').localeCompare(b.due_date || '')), late = O.filter(r => r.due_date < T), money = A => sumByCur(A.filter(r => r.amount != null).map(r => ({ currency:r.currency, amount:r.amount }))), canMark = can('sales', 'orders', 'muhasebe', 'admin');
  const cur = Object.entries(O.reduce((o, r) => (o[r.currency] = (o[r.currency] || 0) + 1, o), {})).sort((a, b) => b[1] - a[1])[0]?.[0] || 'USD', sum = A => A.reduce((n, r) => n + (r.currency === cur ? +r.amount || 0 : 0), 0), w0 = addDays(T, -((new Date(T + 'T00:00:00').getDay() + 6) % 7));
  const C = [['Gecikmiş', late], ...[...Array(8)].map((_, i) => { const a = addDays(w0, i * 7), b = addDays(a, 7); return [i ? fmtDM(a) : 'Bu hafta', O.filter(r => r.due_date >= T && r.due_date >= a && r.due_date < b)]; }), ['Sonrası', O.filter(r => r.due_date >= addDays(w0, 56))]], mx = Math.max(1, ...C.map(x => sum(x[1]))), mo = T.slice(0, 7), short = n => n >= 1e3 ? Math.round(n / 1e3).toLocaleString('tr-TR') + ' bin' : Math.round(n).toLocaleString('tr-TR');
  shell('tahsilat', yHead('Tahsilat', 'Hangi hafta ne kadar para bekleniyor. Dahili siparişler hariç.') + yStats([[money(late), `Gecikmiş, ${late.length} ödeme`, late.length], [money(O.filter(r => r.due_date >= T && r.due_date <= addDays(T, 28))), 'Önümüzdeki 4 hafta'], [money(O), 'Toplam beklenen'], [money(all.filter(r => (r.received_at || '').slice(0, 7) === mo)), 'Bu ay gelen']])
    + `<div class="y-box y-cols" role="img" aria-label="${C.map(([l, A]) => `${l}: ${money(A)}`).join('; ')}">${C.map(([l, A], i) => `<div class="${i ? '' : 'x'}" title="${l}\n${A.length} ödeme · ${money(A)}"><span>${sum(A) ? short(sum(A)) : ''}</span><i style="height:${sum(A) / mx * 120}px"></i><em>${l}</em></div>`).join('')}</div><p class="sub">Grafikteki tutarlar ${esc(cur)}${O.some(r => r.currency !== cur) ? '; diğer para birimleri yalnız listede' : ''}.</p>${colWarn(all)}
    <h2 class="mt">Bekleyen ödemeler</h2><div class="y-box">${O.map(r => { const n = days(T, r.due_date); return `<div class="y-tr"><span class="hname"><b>${esc(r.customer || '')}</b><span class="sub">${S.deals.some(d => d.id === r.deal_id) ? `<a href="#/kayit/${r.deal_id}" class="mono">${esc(r.ref_no || '')}</a>` : `<span class="mono">${esc(r.ref_no || '')}</span>`}${r.note ? ' · ' + esc(r.note) : ''}</span></span><span>${n < 0 ? `<span class="late-txt">${-n} gün gecikti</span>` : n === 0 ? '<span class="amber-txt">Bugün</span>' : `${n} gün sonra`}<span class="sub">Vade ${fmtD(r.due_date)}</span></span><b class="num">${r.amount == null ? 'Tutar yok' : fmtMoney(r.amount, r.currency)}</b>${canMark ? `<span class="y-act"><input type="date" class="coldt" data-id="${r.id}" value="${T}" max="${T}" min="${MIN_DATE}" aria-label="Paranın geldiği gün"><button type="button" class="btn sm colok" data-id="${r.id}">Geldi</button></span>` : ''}</div>`; }).join('') || '<p class="tok">✓ Bekleyen ödeme yok.</p>'}</div><div class="hleg"><span>Gelen ödemeler, geri alma ve CSV Tablo görünümünde</span></div>`);
  qa('.colok').forEach(b => b.onclick = () => { const dt = q(`.coldt[data-id="${b.dataset.id}"]`).value; if (!dt) return toast('Paranın geldiği günü seç', true); if (dt > T) return toast('Gelecek tarih olamaz', true); busy(b, async () => { if (await payMark(+b.dataset.id, dt)) yCollect(); }); });
}
// Tüm kayıtlar: fırsattan ödemeye tek çizgi
const yAl = { f:'', q:'', y:'', n:40 };
function yAll(){
  const s = yAl, pay = canPay(), N = ['Fırsat', 'Bekleyen', 'Üretim', 'Gönderim', ...(pay ? ['Ödeme'] : [])], PB = {}; (S.payments || []).forEach(p => (PB[p.deal_id] ||= []).push(p));
  // ödeme planı olmayan gönderilmiş siparişte ödeme durumu bilinmez: 3.5 = gönderim bitti, ödeme durağı boş
  const life = d => d.status === 'shipped' ? !pay ? 4 : !PB[d.id] ? 3.5 : PB[d.id].every(p => p.received_at) ? 5 : 4 : ({ pipeline:0, waiting:1, production:2 })[d.status] ?? -1, dt = d => d.order_date || d.lead_date || '', yrs = [...new Set(S.deals.map(d => dt(d).slice(0, 4)).filter(Boolean))].sort().reverse();
  shell('kayitlar/all', yHead('Tüm kayıtlar', 'Her kayıt fırsattan ' + (pay ? 'ödemeye' : 'gönderime') + ' kadar aynı çizgide.') + `<div class="toolbar noprint"><input type="search" id="yaq" value="${esc(s.q)}" placeholder="Numara, müşteri ya da ürün" aria-label="Kayıt ara"><select id="yay" aria-label="Yıl"><option value="">Tüm yıllar</option>${yrs.map(y => `<option ${s.y === y ? 'selected' : ''}>${y}</option>`).join('')}</select><div class="seg">${[['', 'Hepsi'], ...['pipeline', 'waiting', 'production', 'shipped', 'lost', 'archived'].map(k => [k, STATUSES[k]])].map(([k, t]) => `<button type="button" data-yf="${k}" class="${s.f === k ? 'on' : ''}" aria-pressed="${s.f === k}">${t}</button>`).join('')}</div><span class="sub" id="yan"></span></div><div id="hat"></div><p id="yam"></p><div class="hleg"><span><b class="hs-bitti">✓</b>Tamamlandı</span><span><b class="hs-devam"></b>Şu an burada</span>${pay ? '<span>Ödeme planı girilmemiş siparişte ödeme durağı boş kalır</span>' : ''}<span>CSV ve ayrıntılı süzgeçler Tablo görünümünde</span></div>`);
  const draw = () => { const w = gsFold(s.q).split(/\s+/).filter(Boolean), L = S.deals.filter(d => (!s.f || d.status === s.f) && (!s.y || dt(d).startsWith(s.y))).filter(d => { const t = gsFold([d.order_no, d.opp_no, custName(d), hatItems(d), d.description].join(' ')); return w.every(x => t.includes(x)); }).sort((a, b) => dt(b).localeCompare(dt(a)) || b.id - a.id), M = L.slice(0, s.n);
    q('#yan').textContent = `${L.length} kayıt · ${fmtUSD(L.reduce((n, d) => n + (+d.amount_usd || 0), 0))}`;
    q('#hat').innerHTML = `<div class="hat"><div class="hrow hd"><span>Kayıt</span><span class="hhead" style="--n:${N.length}">${N.map(x => `<span>${x}</span>`).join('')}</span><span>Tutar</span><span>Tarih</span></div>${M.map(d => { const l = life(d); return `<a class="hrow" href="#/kayit/${d.id}"><span class="hname"><b>${esc(custName(d))}</b><span class="sub"><span class="mono">${esc(refNo(d))}</span> · ${esc(hatItems(d))}</span></span>${l < 0 ? `<span class="sub">${STATUSES[d.status]}</span>` : yLineOf(N, l)}<span class="hship"><b>${fmtUSD(d.amount_usd)}</b></span><span class="hmat"><span class="sub">${d.order_date ? 'Sipariş' : 'Fırsat'} ${fmtD(dt(d))}</span></span></a>`; }).join('') || '<p class="tok">Eşleşen kayıt yok.</p>'}</div>`;
    q('#yam').innerHTML = L.length > M.length ? `<button type="button" class="btn">${Math.min(40, L.length - M.length)} kayıt daha göster</button>` : ''; const b = q('#yam button'); if (b) b.onclick = () => { s.n += 40; draw(); }; };
  s.n = 40; draw(); q('#yaq').oninput = e => { s.q = e.target.value; s.n = 40; draw(); }; q('#yay').onchange = e => { s.y = e.target.value; s.n = 40; draw(); };
  qa('[data-yf]').forEach(b => b.onclick = () => { s.f = b.dataset.yf; s.n = 40; qa('[data-yf]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); draw(); });
}
// Yoklama: bugün kim nerede + son dört hafta; kayıt eski sayfayla aynı işlevi kullanır (attWrite)
async function yAtt(){
  const h = location.hash, T = today(), D = []; for (let i = 0; D.length < 20; i++) { const d = addDays(T, -i); if ((new Date(d + 'T00:00:00').getDay() + 6) % 7 < 5) D.unshift(d); }
  const [pr, dr] = await Promise.all([sb.from('att_people').select('*').order('sort').order('name'), fetchAll(() => sb.from('att_days').select('person_id,day,code,admin_lock').gte('day', D[0]).lte('day', T).order('day').order('person_id'))]); if (location.hash !== h) return;
  if (pr.error) return shell('calisma-plani', yHead('Yoklama', '') + `<div class="empty">${esc(dbErr(pr.error))}</div>`);
  const all = pr.data || [], P = all.filter(p => p.active), M = {}; (dr.data || []).forEach(x => M[x.person_id + '|' + x.day] = x); const td = D[D.length - 1], isT = td === T, me = attMine(all), code = (p, d) => (M[p + '|' + d] || {}).code || '', cls = { x:'a1', G:'a2', U:'a3', '/':'a4', 'İ':'a5', R:'a5', '-':'a6', T:'a0' }, c = k => P.filter(p => k.includes(code(p.id, td)) && code(p.id, td)).length, mine = me != null && isT, lock = mine && (M[me + '|' + td] || {}).admin_lock;
  shell('calisma-plani', yHead('Yoklama', `${isT ? 'Bugün' : 'Son iş günü'} kim nerede ve son dört haftanın düzeni.`, bellBtn()) + yStats([[c(['x', 'G', '/']), 'İşte'], [c(['U']), 'Uzaktan'], [c(['İ', 'R']), 'İzinli ya da raporlu'], [P.filter(p => !code(p.id, td)).length, 'Henüz doldurmadı']])
    + (me == null && !can('admin') ? `<div class="banner">E-posta adresin (${esc(S.profile.email || '')}) yoklama listesinde yok; yöneticiden eklemesini iste.</div>` : '')
    + (mine ? `<div class="toolbar"><b>Bugünkü durumun</b>${lock ? '<span class="sub">Yönetici işaretledi, değiştirilemez.</span>' : `<div class="seg">${['x', 'U', '/', 'İ', 'R'].map(k => `<button type="button" data-ya="${k}" class="${code(me, td) === k ? 'on' : ''}" aria-pressed="${code(me, td) === k}">${ATT[k][2]}</button>`).join('')}</div><span class="sub">Geç geldiysen ve başka günler için Tablo görünümünü aç</span>`}</div>` : '')
    + `<div class="y-box y-att"><div class="y-ar hd"><span>Kişi</span><span class="y-ad">${D.map((d, i) => `<span>${i % 5 ? '' : fmtDM(d)}</span>`).join('')}</span><span>${isT ? 'Bugün' : fmtDM(td)}</span></div>${P.map(p => { const k = code(p.id, td); return `<div class="y-ar"><b>${esc(p.name)}${p.id === me ? ' <span class="sub">(sen)</span>' : ''}</b><span class="y-ad">${D.map(d => { const x = code(p.id, d); return `<i class="${x ? cls[x] : ''}" title="${esc(p.name)}\n${fmtD(d)}: ${x ? ATT[x][0] : 'Doldurulmadı'}"></i>`; }).join('')}</span><span>${k ? ATT[k][0] : '<span class="amber-txt">Doldurmadı</span>'}</span></div>`; }).join('')}</div>
    <div class="hleg">${[['a1', 'Geldi'], ['a2', 'Geç geldi'], ['a3', 'Uzaktan'], ['a4', 'Yarım gün'], ['a5', 'İzinli, raporlu'], ['a6', 'Gelmedi'], ['a0', 'Tatil']].map(([k, t]) => `<span><b class="y-sq ${k}"></b>${t}</span>`).join('')}</div>`);
  bindBell();
  qa('[data-ya]').forEach(b => b.onclick = () => busy(b, async () => { if (code(me, td) === b.dataset.ya) return; const r = await attWrite(me, td, b.dataset.ya); if (r.error) return toast(dbErr(r.error), true); await loadAttToday(); toast('Kaydedildi'); yAtt(); }));
}
// Kalite panosu: önce işler, yanında süreçler ve belgeleri
function yKys(K){
  const Q = todaySections().filter(x => /^q/.test(x.id || '') && x.rows.length), act = K.P.filter(p => p.status === 'aktif'), k3 = ['doc', 'form', 'register'], n = (m, k) => m.items.filter(i => k === 'register' ? ['register', 'report'].includes(i.kind) : i.kind === k).length;
  return yHead('Kalite panosu', 'Kalitede ilgilenilecek işler ve süreçlerin belgeleri.', `<div class="noprint" style="display:flex;gap:8px;flex-wrap:wrap">${K.BY['ACR-LS-KY-90'] ? '<a class="btn" href="#/kalite/i/ACR-LS-KY-90">Takip listesini aç</a>' : ''}<a class="btn" href="#/kalite/proje/yeni">Yeni proje başlat</a><a class="btn" href="#/kalite/yukle">İçeriği güncelle</a></div>`)
    + `<div class="y-two"><section><h2>Önce bunlar</h2><div class="y-box">${Q.map(yDo).join('') || '<p class="tok">✓ Bekleyen kalite işi yok.</p>'}</div><h2 class="mt">Bana atanmış formlar ve görevler</h2><div id="kmine"><p class="small">Yükleniyor…</p></div></section>
    <section><h2>Süreçler ve belgeleri</h2><div class="y-box">${K.M.map(m => `<a class="y-mod" href="#/kalite/m/${esc(m.id)}"><span class="hname"><b>${m._no} · ${esc(m.title)}</b><span class="sub">${esc(m.owner)}</span></span><span class="y-dc" role="img" aria-label="${n(m, 'doc')} prosedür, ${n(m, 'form')} form, ${n(m, 'register')} kayıt">${k3.map(k => n(m, k) ? `<i class="${k}">${'<u></u>'.repeat(n(m, k))}</i>` : '').join('')}</span></a>`).join('')}</div><div class="hleg"><span class="y-dc"><i class="doc"><u></u></i>Prosedür, plan</span><span class="y-dc"><i class="form"><u></u></i>Form</span><span class="y-dc"><i class="register"><u></u></i>Kayıt, rapor</span><span>Her kare bir belge</span></div>
    <h2 class="mt">Aktif projeler</h2><div class="y-box">${act.map(p => `<a class="y-mod" href="#/kalite/proje/${p.id}"><span class="hname"><b>${esc(p.name)}</b><span class="sub">${esc(p.short || [KYS_PKIND[p.kind], p.customer].filter(Boolean).join(' · '))}</span></span><span class="mono">${esc(p.code)}</span></a>`).join('') || '<p class="tok">Aktif proje yok.</p>'}</div></section></div>
    <p class="small noprint" style="margin-top:18px">${esc(K.META.docNo || '')} · Rev ${esc(K.META.rev || '')} · ${esc(K.META.date || '')}${K.at ? ` · içerik yüklendi ${fmtDT(K.at)}${K.by ? ', ' + esc(K.by) : ''}` : ''}</p>`;
}

// Üretim panosu: üretimdeki siparişler, şu an bulundukları aşamaya göre sütunlarda
const boardState = { mine:false };
async function viewBoard(){
  await loadStages();
  if (yeni() && boardView() !== 'pano') return boardView() === 'takvim' ? viewHatCal() : viewHat();
  const T = today(), due = d => d.planned_ship_date || d.requested_ship_date;
  const deps = myDeps(), st = boardState;
  const prod = S.deals.filter(d => d.status === 'production').sort((a, b) => (due(a) || '9999').localeCompare(due(b) || '9999'));
  const wait = S.deals.filter(d => d.status === 'waiting').sort((a, b) => (due(a) || '9999').localeCompare(due(b) || '9999'));
  const cols = STG.map(([k, n]) => [k, n, prod.filter(d => (curStage(d.id) || [])[0] === k)]);
  const show = cols.filter(([k]) => !st.mine || !deps.length || deps.includes(k));
  const card = (d, k) => { const s = stOf(d.id, k), late = due(d) && due(d) < T;
    return `<article class="bcard${late ? ' late' : ''}" data-stgrow="${k}" data-bid="${d.id}"><a href="#/kayit/${d.id}" class="bc-top"><span class="mono">${esc(refNo(d))}</span> ${stgDots(d.id)}</a>
      <div class="bc-cust">${esc(custName(d))}</div>
      <div class="items">${Object.entries(d.items || {}).map(([c, qn]) => `<span>${fmtN(qn)}× ${esc(prodName(c))}</span>`).join('') || `<span>${esc(d.description || '')}</span>`}</div>
      <div class="bc-meta">${due(d) ? `<span class="${late ? 'late-txt' : ''}">${late ? days(due(d), T) + ' gün gecikti' : 'Sevk ' + fmtD(due(d))}</span>` : '<span class="sub">sevk tarihi yok</span>'}
        ${s.status === 'devam' ? `<span class="amber-txt">● devam · ${esc((s.updated_by_name || '').split(' ')[0])}</span>` : ''}
        ${stgWait(d) != null ? `<span class="${stgWait(d) >= 7 ? 'late-txt' : 'sub'}" title="Bu aşamada bekleme süresi">${stgWait(d) ? stgWait(d) + ' gündür bu aşamada' : 'bugün geldi'}</span>` : ''}</div>
      ${s.note ? `<div class="bc-note">${esc(s.note)}</div>` : ''}
      <div class="bc-act">${stgActions(d, k, true)}</div></article>`; };
  // üretime alınmamış siparişler: aşaması yok, yalnız bilgi; üretime alma sipariş sayfasında
  const waitCard = d => `<article class="bcard"><a href="#/kayit/${d.id}" class="bc-top"><span class="mono">${esc(refNo(d))}</span></a><div class="bc-cust">${esc(custName(d))}</div>
      <div class="items">${Object.entries(d.items || {}).map(([c, qn]) => `<span>${fmtN(qn)}× ${esc(prodName(c))}</span>`).join('') || `<span>${esc(d.description || '')}</span>`}</div>
      <div class="bc-meta">${due(d) ? `<span class="${due(d) < T ? 'late-txt' : ''}">İstenen sevk ${fmtD(due(d))}</span>` : '<span class="sub">sevk tarihi yok</span>'}</div></article>`;
  const showWait = !st.mine || !deps.length;
  shell('uretim-pano', `<div class="pagehead"><div><h1>Üretim panosu</h1><p class="lede">Üretimdeki ${prod.length} sipariş, şu an bulundukları aşamaya göre; en solda üretime alınmayı bekleyen ${wait.length} sipariş. Her bölüm kendi sütunundaki siparişi ilerletir; "Bitti" deyince sipariş bir sonraki bölüme geçer. Sıralama: sevk tarihi en yakın üstte.</p></div></div>
    ${yeni() ? `<div class="toolbar noprint">${boardTabs()}${boardDeps()}</div>` : deps.length ? `<div class="toolbar"><div class="seg"><button data-bm="0" class="${st.mine ? '' : 'on'}">Tüm aşamalar</button><button data-bm="1" class="${st.mine ? 'on' : ''}">Benim bölümüm (${deps.map(stgName).join(', ')})</button></div></div>` : ''}
    <div class="pboard" style="--bcols:${show.length + (showWait ? 1 : 0)}">${showWait ? `<section class="bcol bwait"><header><h2>Bekleyen</h2><span class="tcount">${wait.length}</span></header>${wait.length ? wait.map(waitCard).join('') : '<p class="tok">✓ Üretime alınmayı bekleyen sipariş yok.</p>'}</section>` : ''}${show.map(([k, n, ds]) => `<section class="bcol${deps.includes(k) ? ' mine' : ''}"><header><h2>${n}</h2><span class="tcount">${ds.length}</span></header>
      ${ds.length ? ds.map(d => card(d, k)).join('') : '<p class="tok">✓ Bu aşamada bekleyen sipariş yok.</p>'}</section>`).join('')}</div>`);
  boardBind();
  qa('.bcard').forEach(el => { const d = S.deals.find(x => x.id === +el.dataset.bid); bindStgActions(el, d, () => viewBoard()); });
}

// ---------------------------------------------------------------- CHECKLIST (müşteriye giden belge)
// Ürün şablonu → sipariş üretime girince her ürün adedi için kopyası (sunucuda _checklist_sync). Kopya şablondan bağımsızdır.
const CL_SEC = [['component','Bileşenler','Components'], ['packaging','Paketleme','Packaging Checklist'], ['test','Test','Test Checklist'], ['final','Son kontrol','Final Inspection']];
const CL_RES = { pass:['Uygun','PASS'], fail:['Red','REJECTED'], conditional:['Şartlı kabul','CONDITIONAL ACCEPTANCE'] };
const CL_FILE = { rapor:'Test raporu', foto:'Fotoğraf', diger:'Diğer' };
const canCl = () => can('production', 'admin');
const clQty = k => k === 'component' || k === 'packaging';
const clOrd = a => a.slice().sort((x, y) => CL_SEC.findIndex(s => s[0] === x.section) - CL_SEC.findIndex(s => s[0] === y.section) || x.sort - y.sort || x.id - y.id);
const clItem = x => ({ section:x.section, grp:x.grp || '', name:x.name || '', qty:x.qty ?? '', ok:!!x.ok, note:x.note || '' });
// madde tabloları (şablon ve sipariş checklist'i ortak): satır ekle / sil / sırala; fill = işaret + not sütunu
function clEditor(box, items, fill, ro){
  const draw = () => {
    box.innerHTML = CL_SEC.map(([k, tr]) => { const rows = items.map((x, i) => [x, i]).filter(([x]) => x.section === k);
      if (ro && !rows.length) return '';
      return `<section class="panel mt"><h2>${tr} <span class="sub" style="font-weight:400">· ${rows.length} madde${fill && rows.length ? ` · ${rows.filter(([x]) => x.ok).length} işaretli` : ''}</span></h2>
        ${rows.length ? `<div class="tablewrap"><table class="cltab"><thead><tr>${fill ? `<th class="nosort">${k === 'component' || k === 'packaging' ? 'Acrome' : 'Durum'}</th>` : ''}${k === 'final' ? '<th class="nosort">Bölüm</th>' : ''}<th class="nosort">Madde</th>${clQty(k) ? '<th class="nosort">Adet</th>' : ''}${fill ? '<th class="nosort">Not</th>' : ''}${ro ? '' : '<th class="nosort"></th>'}</tr></thead><tbody>
        ${rows.map(([x, i]) => `<tr data-i="${i}">${fill ? `<td><input type="checkbox" data-f="ok" ${x.ok ? 'checked' : ''} ${ro ? 'disabled' : ''} aria-label="İşaretle"></td>` : ''}
          ${k === 'final' ? `<td>${ro ? esc(x.grp) : `<input data-f="grp" value="${esc(x.grp)}" maxlength="120" aria-label="Bölüm">`}</td>` : ''}
          <td class="clname">${ro ? esc(x.name) : `<input data-f="name" value="${esc(x.name)}" maxlength="300" aria-label="Madde">`}</td>
          ${clQty(k) ? `<td class="clqty">${ro ? esc(x.qty) : `<input data-f="qty" value="${esc(x.qty)}" maxlength="20" aria-label="Adet">`}</td>` : ''}
          ${fill ? `<td>${ro ? esc(x.note) : `<input data-f="note" value="${esc(x.note)}" maxlength="500" aria-label="Not">`}</td>` : ''}
          ${ro ? '' : `<td class="clact"><button type="button" class="btn sm" data-mv="-1" title="Yukarı" aria-label="Yukarı">↑</button><button type="button" class="btn sm" data-mv="1" title="Aşağı" aria-label="Aşağı">↓</button><button type="button" class="btn sm" data-rm title="Satırı sil" aria-label="Satırı sil">✕</button></td>`}</tr>`).join('')}</tbody></table></div>` : '<p class="sub" style="margin:0">Madde yok.</p>'}
        ${ro ? '' : `<p style="margin:10px 0 0"><button type="button" class="btn sm" data-add="${k}">+ Madde ekle</button></p>`}</section>`; }).join('');
  };
  draw();
  if (ro) return;
  box.oninput = e => { const f = e.target.dataset.f, tr = e.target.closest('tr[data-i]'); if (!f || !tr) return; items[+tr.dataset.i][f] = f === 'ok' ? e.target.checked : e.target.value; };
  box.onchange = e => { if (e.target.dataset.f === 'ok') draw(); };
  box.onclick = e => { const b = e.target.closest('button'); if (!b) return; const tr = b.closest('tr[data-i]'), i = tr ? +tr.dataset.i : -1;
    if (b.dataset.add) { const k = b.dataset.add, last = items.filter(x => x.section === k).pop();
      items.push({ section:k, grp:last ? last.grp : '', name:'', qty:clQty(k) ? '1' : '', ok:false, note:'' }); draw();
      const ins = qa(`tr[data-i="${items.length - 1}"] [data-f=name]`, box)[0]; ins && ins.focus(); return; }
    if (b.dataset.rm != null) { items.splice(i, 1); return draw(); }
    if (b.dataset.mv) { const d = +b.dataset.mv, sec = items[i].section; let j = i + d;
      while (j >= 0 && j < items.length && items[j].section !== sec) j += d;
      if (j >= 0 && j < items.length) { [items[i], items[j]] = [items[j], items[i]]; draw(); } }
  };
}
const clCount = its => { const n = (its || []).length, k = (its || []).filter(x => x.ok).length; return n ? `${k}/${n}` : '—'; };

async function viewClTemplates(){
  shell('checklist-sablon', '<div class="empty">Yükleniyor…</div>');
  const { data, error } = await sb.from('checklist_templates').select('*,checklist_template_items(section)').order('product_code').order('name');
  const T = data || [], sortP = c => (S.products.find(p => p.code === c) || { sort:999 }).sort;
  T.sort((a, b) => sortP(a.product_code) - sortP(b.product_code) || (b.is_default - a.is_default) || a.name.localeCompare(b.name, 'tr'));
  shell('checklist-sablon', `<div class="pagehead"><div><h1>Checklist şablonları</h1><p class="lede">Müşteriye giden checklist'in ürün başına şablonu. Sipariş üretime girince her ürün adedi için <b>varsayılan</b> şablonun kopyası açılır; şablonu değiştirmek açılmış checklist'leri etkilemez. Çıktı İngilizcedir; maddeleri İngilizce yazın.</p></div>
    ${canCl() ? '<a class="btn primary" href="#/checklist-sablon/yeni">+ Yeni şablon</a>' : ''}</div>
    ${error ? `<div class="banner">${esc(dbErr(error))}</div>` : ''}
    <div class="tablewrap">${T.length ? `<table><thead><tr><th class="nosort">Ürün</th><th class="nosort">Şablon</th><th class="nosort">Seri eki</th>${CL_SEC.map(s => `<th class="nosort num">${s[1]}</th>`).join('')}<th class="nosort">Durum</th></tr></thead><tbody>
      ${T.map(t => `<tr data-t="${t.id}"><td>${esc(t.product_code ? prodName(t.product_code) : '—')}</td><td><b>${esc(t.name)}</b>${t.note ? `<div class="sub">${esc(t.note)}</div>` : ''}</td><td class="mono">${t.serial_code ? '-' + esc(t.serial_code) : ''}</td>
        ${CL_SEC.map(s => `<td class="num">${(t.checklist_template_items || []).filter(x => x.section === s[0]).length || ''}</td>`).join('')}
        <td>${!t.active ? '<span class="pill st-archived">Pasif</span>' : t.is_default ? '<span class="pill st-shipped">Varsayılan</span>' : '<span class="sub">elle seçilir</span>'}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Henüz şablon yok.</div>'}</div>
    <p class="note mt">Şablonu olmayan ürünlerde (kontrolcüler, Diğer…) otomatik checklist açılmaz; gerekirse sipariş sayfasından boş checklist eklenir.</p>`);
  qa('tr[data-t]').forEach(tr => tr.onclick = () => location.hash = '#/checklist-sablon/' + tr.dataset.t);
}

async function viewClTemplate(id){
  let t = { name:'', product_code:'', serial_code:'', is_default:false, active:true, note:'' }, items = [];
  if (id) {
    const [a, b] = await Promise.all([sb.from('checklist_templates').select('*').eq('id', id).maybeSingle(), sb.from('checklist_template_items').select('*').eq('template_id', id)]);
    if (!a.data) return shell('checklist-sablon', `<p><a href="#/checklist-sablon">← Şablonlar</a></p><h1>Şablon bulunamadı</h1>`);
    t = a.data; items = clOrd(b.data || []).map(clItem);
  }
  const ro = !canCl();
  shell('checklist-sablon', `<p><a href="#/checklist-sablon">← Şablonlar</a></p>
    <div class="pagehead"><div><h1>${id ? esc(t.name) : 'Yeni checklist şablonu'}</h1><p class="lede">${id ? `Son değişiklik: ${esc(t.updated_by_name || '—')} · ${fmtDT(t.updated_at)}. ` : ''}Değişiklik yalnız bundan sonra açılacak checklist'lere geçer.</p></div>
      ${ro ? '' : `<div style="display:flex;gap:8px;flex-wrap:wrap">${id ? '<button class="btn" id="tcopy" type="button">Kopya oluştur</button><button class="btn danger" id="tdel" type="button">Sil</button>' : ''}</div>`}</div>
    <form id="tf" class="fs" novalidate><div class="row">
      <label class="f">Şablon adı <span class="hint">çıktıda ürün başlığı</span><input name="name" required maxlength="120" value="${esc(t.name)}" ${ro ? 'disabled' : ''}></label>
      <label class="f">Ürün<select name="product_code" ${ro ? 'disabled' : ''}><option value="">— genel —</option>${S.products.filter(p => p.active || p.code === t.product_code).map(p => `<option value="${esc(p.code)}" ${p.code === t.product_code ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <label class="f">Seri no eki <span class="hint">ör. 08 → ACRPO546-08</span><input name="serial_code" maxlength="6" value="${esc(t.serial_code || '')}" ${ro ? 'disabled' : ''}></label></div>
      <div class="row"><label class="f chk"><input type="checkbox" name="is_default" ${t.is_default ? 'checked' : ''} ${ro ? 'disabled' : ''}> Varsayılan (üretime girince bu şablondan açılır)</label>
      <label class="f chk"><input type="checkbox" name="active" ${t.active ? 'checked' : ''} ${ro ? 'disabled' : ''}> Aktif</label>
      <label class="f">Not<input name="note" maxlength="500" value="${esc(t.note || '')}" ${ro ? 'disabled' : ''}></label></div>
      <div id="tits"></div>
      ${ro ? '<p class="note">Şablonu yalnız Üretim ve Yönetici değiştirebilir.</p>' : '<p class="mt"><button class="btn primary" type="submit">Şablonu kaydet</button></p>'}</form>`);
  clEditor(q('#tits'), items, false, ro);
  if (ro) return;
  const f = q('#tf');
  const save = (asNew) => { const g = n => f[n].value.trim();
    if (!g('name')) return toast('Şablon adı girin', true);
    const head = { name: asNew ? (g('name') + ' (kopya)').slice(0, 120) : g('name'), product_code:g('product_code'), serial_code:g('serial_code'), is_default: asNew ? false : f.is_default.checked, active:f.active.checked, note:g('note') };
    if (head.serial_code && !/^[0-9A-Za-z]{1,6}$/.test(head.serial_code)) return toast('Seri no eki yalnız harf ve rakam (ör. 08)', true);
    const its = items.filter(x => x.name.trim()).map(({ ok, note, ...x }) => x);
    return sb.rpc('checklist_template_save', { p_id: asNew ? null : id, p_tpl: head, p_items: its }).then(({ data, error }) => {
      if (error) return toast(dbErr(error), true);
      toast(asNew ? 'Kopya oluşturuldu' : 'Şablon kaydedildi'); location.hash = '#/checklist-sablon/' + data; if (data === id) viewClTemplate(id); });
  };
  f.onsubmit = e => { e.preventDefault(); busy(e, () => save(false)); };
  q('#tcopy') && (q('#tcopy').onclick = e => busy(e.target, () => save(true)));
  q('#tdel') && (q('#tdel').onclick = async e => { if (!confirmTwice(e.target, 'Açılmış checklist\'ler kalır · tekrar bas')) return;
    const { error } = await sb.rpc('checklist_template_delete', { p_id:id }); if (error) return toast(dbErr(error), true);
    toast('Şablon silindi'); location.hash = '#/checklist-sablon'; });
}

// sipariş sayfasındaki kutu: bu siparişin checklist'leri + elle ekleme
const clBox = d => (d.status === 'production' || d.status === 'shipped') ? `<section class="panel mt" id="clbox"><h2>Checklist</h2><div class="sub">Yükleniyor…</div></section>` : '';
async function loadClBox(d){
  const box = q('#clbox'); if (!box) return;
  const [a, b] = await Promise.all([sb.from('checklists').select('id,product_code,title,serial_no,unit_no,result,check_date,checked_by,checklist_items(ok)').eq('deal_id', d.id).order('product_code').order('unit_no', { nullsFirst:false }).order('id'),
    sb.from('checklist_templates').select('id,name,product_code,is_default').eq('active', true).order('name')]);
  if (!q('#clbox')) return;
  if (a.error) { box.innerHTML = `<h2>Checklist</h2><div class="banner">${esc(dbErr(a.error))}</div>`; return; }
  const C = a.data || [], T = b.data || [], items = d.items || {}, ed = canCl();
  const over = c => c.unit_no != null && c.unit_no > Math.floor(+items[c.product_code] || 0);
  const noTpl = Object.keys(items).filter(k => !T.some(t => t.is_default && t.product_code === k) && (S.products.find(p => p.code === k) || {}).category !== 'kontrolcu');
  const opts = [...new Set([...Object.keys(items), ...T.map(t => t.product_code).filter(Boolean)])];
  box.innerHTML = `<h2>Checklist <span class="sub" style="font-weight:400">· müşteriye giden belge, her ürün adedi için bir tane</span></h2>
    ${C.length ? `<div class="tablewrap"><table><thead><tr><th class="nosort">Seri no</th><th class="nosort">Ürün</th><th class="nosort num">İşaretli</th><th class="nosort">Kontrol</th><th class="nosort">Sonuç</th></tr></thead><tbody>
      ${C.map(c => `<tr data-cl="${c.id}"><td>${unitLink(c.serial_no)}</td><td>${esc(c.title)}${c.unit_no == null ? ' <span class="chip">elle</span>' : ''}${over(c) ? ' <span class="chip dupchip" title="Sipariş adedi azaldı; doldurulmuş olduğu için silinmedi">adetten fazla</span>' : ''}</td>
        <td class="num">${clCount(c.checklist_items)}</td><td>${c.checked_by ? esc(c.checked_by) + (c.check_date ? ` <span class="sub">${fmtD(c.check_date)}</span>` : '') : '<span class="sub">—</span>'}</td><td>${c.result ? esc(CL_RES[c.result][0]) : '<span class="sub">—</span>'}</td></tr>`).join('')}</tbody></table></div>`
      : `<p class="sub" style="margin:0">${d.status === 'production' ? 'Bu siparişte şablonu olan ürün yok.' : 'Checklist açılmamış.'}</p>`}
    ${noTpl.length ? `<p class="note">Şablonu olmayan ürün: ${noTpl.map(k => esc(prodName(k)) + ' ×' + fmtN(items[k])).join(', ')} — gerekirse aşağıdan boş checklist ekleyin.</p>` : ''}
    ${ed ? `<div class="fup"><select id="clp" aria-label="Ürün">${opts.map(k => `<option value="${esc(k)}">${esc(prodName(k))}</option>`).join('')}</select><select id="clt" aria-label="Şablon"></select><button class="btn sm" id="cladd" type="button">+ Checklist ekle</button>
      ${d.status === 'production' ? '<button class="btn sm" id="clsync" type="button" title="Sipariş kalemlerine göre eksik checklist\'leri varsayılan şablondan açar">Eksikleri şablondan aç</button>' : ''}</div>` : ''}`;
  qa('tr[data-cl]', box).forEach(tr => tr.onclick = () => location.hash = '#/checklist/' + tr.dataset.cl);
  if (!ed) return;
  const fillT = () => { const p = q('#clp').value; q('#clt').innerHTML = T.filter(t => t.product_code === p).map(t => `<option value="${t.id}">${esc(t.name)}${t.is_default ? ' (varsayılan)' : ''}</option>`).join('') + '<option value="">Boş checklist</option>'; };
  q('#clp').onchange = fillT; fillT();
  q('#cladd').onclick = e => busy(e.target, async () => { const { data, error } = await sb.rpc('checklist_add', { p_deal:d.id, p_product:q('#clp').value || null, p_template:+q('#clt').value || null });
    if (error) return toast(dbErr(error), true); location.hash = '#/checklist/' + data; });
  q('#clsync') && (q('#clsync').onclick = e => busy(e.target, async () => { const { data, error } = await sb.rpc('checklist_sync', { p_deal:d.id });
    if (error) return toast(dbErr(error), true); toast(data ? `${data} checklist açıldı` : 'Eksik checklist yok'); loadClBox(d); }));
}

// doldurma ekranı
async function viewChecklist(id){
  shell('kayitlar/production', '<div class="empty">Yükleniyor…</div>');
  const [a, b] = await Promise.all([sb.from('checklists').select('*').eq('id', id).maybeSingle(), sb.from('checklist_items').select('*').eq('checklist_id', id)]);
  const c = a.data, d = c && S.deals.find(x => x.id === c.deal_id);
  if (!c || !d) return shell('kayitlar/production', `<h1>Checklist bulunamadı</h1><p><a href="#/kayitlar/production">Üretimdeki siparişler</a></p>`);
  const items = clOrd(b.data || []).map(clItem), ro = !canCl();
  const T = c.product_code && !c.edited_at && !ro ? ((await sb.from('checklist_templates').select('id,name').eq('product_code', c.product_code).eq('active', true).order('name')).data || []) : [];
  const qty = Math.floor(+(d.items || {})[c.product_code] || 0), canDel = !ro && (c.unit_no == null || c.unit_no > qty || can('admin'));
  const H = { title:c.title, serial_no:c.serial_no || '', checked_by:c.checked_by || (ro ? '' : S.profile.full_name || ''), check_date:c.check_date || (ro ? '' : today()), result:c.result || '', test_note:c.test_note || '' };
  shell('kayitlar/' + d.status, `<div class="noprint"><p><a href="#/kayit/${d.id}">← ${esc(refNo(d))} · ${esc(custName(d))}</a></p>
    <div class="pagehead"><div><h1>${esc(c.title)} <span style="font-size:.7em">${c.serial_no ? unitLink(c.serial_no) : ''}</span></h1><p class="lede">Müşteriye giden checklist. Satır ekleyip çıkarmak yalnız bu checklist'i değiştirir, şablonu etkilemez.${c.updated_by_name ? ` Son kayıt: ${esc(c.updated_by_name)} · ${fmtDT(c.updated_at)}.` : ''}</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="clprint" type="button">Yazdır / PDF</button>${canDel ? '<button class="btn danger" id="cldel" type="button">Sil</button>' : ''}</div></div>
    <form id="clf" class="fs" novalidate><div class="row r4">
      <label class="f">Ürün başlığı <span class="hint">çıktıda</span><input name="title" maxlength="120" value="${esc(H.title)}" ${ro ? 'disabled' : ''}></label>
      <label class="f">Seri no<input name="serial_no" maxlength="60" value="${esc(H.serial_no)}" ${ro ? 'disabled' : ''}></label>
      <label class="f">Checked by<input name="checked_by" maxlength="120" value="${esc(H.checked_by)}" ${ro ? 'disabled' : ''}></label>
      <label class="f">Tarih<input name="check_date" type="date" value="${esc(H.check_date)}" min="${MIN_DATE}" max="${MAX_DATE}" ${ro ? 'disabled' : ''}></label></div>
      <div class="row"><label class="f">Genel sonuç<select name="result" ${ro ? 'disabled' : ''}><option value="">—</option>${Object.entries(CL_RES).map(([k, v]) => `<option value="${k}" ${k === H.result ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></label>
      ${T.length > 1 ? `<label class="f">Şablonu değiştir <span class="hint">doldurulmadan önce</span><span style="display:flex;gap:6px"><select id="clrt">${T.map(t => `<option value="${t.id}" ${t.id === c.template_id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select><button class="btn sm" id="clrtb" type="button">Uygula</button></span></label>` : ''}</div>
      <div id="clits"></div>
      <section class="panel mt"><h2>Test notu ve test raporu</h2>
        <label class="f">Test notu <span class="hint">çıktıda görünür; ölçümler, kalibrasyon değerleri, yazılım sürümü…</span><textarea name="test_note" rows="6" maxlength="5000" ${ro ? 'disabled' : ''}>${esc(H.test_note)}</textarea></label>
        <h3 style="font-size:14px;margin:14px 0 6px">Test raporu dosyaları <span class="sub" style="font-weight:400">· çıktıya eklenmez</span></h3><div id="clfiles"><span class="sub">Yükleniyor…</span></div></section>
      ${ro ? '<p class="note">Checklist\'i yalnız Üretim ve Yönetici doldurabilir.</p>' : '<p class="mt"><button class="btn primary" type="submit">Kaydet</button> <span class="sub">Yazdırmadan önce kaydedin; çıktı ekrandaki hâli basar.</span></p>'}</form></div>
    <div class="clprint" id="clpr"></div>`);
  clEditor(q('#clits'), items, true, ro);
  const f = q('#clf'), head = () => ro ? H : Object.fromEntries(['title','serial_no','checked_by','check_date','result','test_note'].map(k => [k, f[k].value.trim()]));
  q('#clprint').onclick = () => { q('#clpr').innerHTML = clPrintHtml(d, { ...c, ...head() }, items); window.print(); };
  const loadF = async () => { const { data } = await sb.from('checklist_files').select('*').eq('checklist_id', id).order('created_at');
    fileList(q('#clfiles'), data || [], { bucket:'uretim', table:'checklist_files', kinds:CL_FILE, kind:'rapor', prefix:`c/${id}`, link:{ checklist_id:id }, canAdd:!ro,
      canDel: x => !ro && (x.uploaded_by === S.profile.id || can('admin')), empty:'Henüz test raporu yüklenmedi.', reload:loadF }); };
  loadF();
  if (ro) return;
  f.onsubmit = e => { e.preventDefault(); busy(e, async () => {
    const { error } = await sb.rpc('checklist_save', { p_id:id, p_head:head(), p_items:items.filter(x => x.name.trim()) });
    if (error) return toast(dbErr(error), true); toast('Checklist kaydedildi'); viewChecklist(id); }); };
  q('#clrtb') && (q('#clrtb').onclick = e => busy(e.target, async () => { const { error } = await sb.rpc('checklist_retemplate', { p_id:id, p_template:+q('#clrt').value });
    if (error) return toast(dbErr(error), true); toast('Şablon değiştirildi'); viewChecklist(id); }));
  q('#cldel') && (q('#cldel').onclick = async e => { if (!confirmTwice(e.target, 'Silinsin mi? Tekrar bas')) return;
    const { error } = await sb.rpc('checklist_delete', { p_id:id }); if (error) return toast(dbErr(error), true);
    toast('Checklist silindi'); location.hash = '#/kayit/' + d.id; });
}

// çıktı (A4, İngilizce): ürün checklist'i + varsa ayrı sayfada son kontrol
function clPrintHtml(d, c, items){
  const enD = v => v ? new Date(v + 'T00:00:00').toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' }) : '';
  const box = v => `<span class="clp-box">${v ? '✓' : ''}</span>`, sec = k => items.filter(x => x.section === k && x.name.trim());
  const head = sub => `<header class="clp-head">${logo()}<div><b>Acrome</b><span>${sub}</span></div></header>`;
  const info = rows => `<table class="clp-info"><tbody>${rows.map(r => `<tr>${r.map(([k, v]) => `<th>${k}</th><td>${esc(v || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const sign = (a, b) => `<div class="clp-sign"><div><span>${a}</span></div><div><span>${b}</span></div></div>`;
  const listT = (k, title, cust) => { const r = sec(k); return r.length ? `<h3>${title}</h3><table class="clp-t"><thead><tr><th>#</th><th>${k === 'packaging' ? 'Item' : 'Component'}</th><th class="n">Qty</th><th class="c">Acrome</th>${cust ? '<th class="c">Customer</th>' : ''}<th>Notes</th></tr></thead><tbody>
    ${r.map((x, i) => `<tr><td class="n">${i + 1}</td><td>${esc(x.name)}</td><td class="n">${esc(x.qty)}</td><td class="c">${box(x.ok)}</td>${cust ? `<td class="c">${box(false)}</td>` : ''}<td>${esc(x.note)}</td></tr>`).join('')}</tbody></table>` : ''; };
  const tests = sec('test'), fin = sec('final'), res = c.result ? CL_RES[c.result][1] : '';
  const p1 = `<div class="clp-page">${head('Product Checklist')}
    ${info([[['Order No', refNo(d)], ['Serial Number', c.serial_no]], [['Customer', custName(d)], ['Date', enD(c.check_date)]], [['Product', c.title], ['Checked by', c.checked_by]]])}
    ${listT('component', 'Components', true)}${listT('packaging', 'Packaging Checklist', true)}
    ${tests.length ? `<h3>Test Checklist</h3><table class="clp-t"><thead><tr><th>#</th><th>Test</th><th class="c">Result</th><th>Description</th></tr></thead><tbody>${tests.map((x, i) => `<tr><td class="n">${i + 1}</td><td>${esc(x.name)}</td><td class="c">${box(x.ok)}</td><td>${esc(x.note)}</td></tr>`).join('')}</tbody></table>` : ''}
    ${(c.test_note || '').trim() ? `<h3>Test Notes</h3><div class="clp-note">${esc(c.test_note.trim())}</div>` : ''}
    ${res && !fin.length ? `<p class="clp-res">Overall result: <b>${res}</b></p>` : ''}
    ${sign('Checked by (Acrome) · Signature', 'Received by (Customer) · Signature')}</div>`;
  if (!fin.length) return p1;
  const grps = [...new Set(fin.map(x => x.grp))];
  return p1 + `<div class="clp-page clp-break">${head('Final Inspection Report')}<h2 class="clp-title">${esc(c.title)} – Final Inspection Report</h2>
    ${info([[['Order / Project', refNo(d)], ['Product', c.title]], [['Serial No', c.serial_no], ['Date', enD(c.check_date)]], [['Customer', custName(d)], ['Inspected by', c.checked_by]]])}
    <table class="clp-t"><thead><tr><th>Inspection item</th><th class="c">Status</th><th>Description / Notes</th></tr></thead><tbody>
    ${grps.map(g => `<tr class="clp-grp"><td colspan="3">${esc(g || '')}</td></tr>${fin.filter(x => x.grp === g).map(x => `<tr><td>${esc(x.name)}</td><td class="c">${box(x.ok)}</td><td>${esc(x.note)}</td></tr>`).join('')}`).join('')}</tbody></table>
    <p class="clp-res">OVERALL RESULT: ${Object.entries(CL_RES).map(([k, v]) => `${box(c.result === k)} ${v[1]}`).join('&nbsp;&nbsp;&nbsp;')}</p>
    ${sign('Inspected by · Signature', 'Quality approval · Signature')}</div>`;
}

// ---------------------------------------------------------------- MASRAF FORMU
// Herkes kendi harcamalarını fiş/fatura görseliyle gönderir; formların hepsini Muhasebe ve Yönetici görür, onaylar, ödendi işaretler.
const EXP_CAT = ['Yemek', 'Ulaşım (taksi, toplu taşıma)', 'Yakıt / otopark / otoyol', 'Konaklama', 'Uçak / tren / otobüs bileti', 'Kargo / posta', 'Malzeme / ofis', 'Temsil / ağırlama', 'Diğer'];
const EXP_ST = { gonderildi:'Onay bekliyor', onaylandi:'Onaylandı', reddedildi:'Reddedildi', odendi:'Ödendi' };
const EXP_CUR = ['TRY', 'USD', 'EUR', 'GBP'];
const canAcc = () => can('muhasebe', 'admin');
const expPill = s => `<span class="pill ex-${s}">${EXP_ST[s] || s}</span>`;
const sumPur = a => sumByCur((a || []).filter(p => +p.total).map(p => ({ currency:p.currency || 'TRY', amount:p.total }))); // alım toplamı: kur çevirmeden para birimine göre ayrı
const sumByCur = items => { const m = {}; (items || []).forEach(i => m[i.currency] = (m[i.currency] || 0) + +i.amount); return Object.entries(m).map(([c, v]) => fmtMoney(v, c)).join(' + ') || '—'; };
async function loadExpPending(){
  if (!canAcc()) { S.expPending = 0; S.expPendingList = []; return; }
  const { data } = await sb.from('expense_reports').select('id,title,user_name,created_at,expense_items(amount,currency)').eq('status', 'gonderildi').order('created_at').limit(50);
  S.expPendingList = data || []; S.expPending = S.expPendingList.length;
}
// telefondan çekilen büyük fotoğrafları yüklemeden önce küçült (≈1800 px, JPEG)
async function shrinkReceipt(file){
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 400e3 || typeof createImageBitmap !== 'function') return file;
  try { const img = await createImageBitmap(file), k = Math.min(1, 1800 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    return b && b.size < file.size ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type:'image/jpeg' }) : file; } catch { return file; }
}
const expItemHtml = i => `<div class="exitem" data-i="${i}">
  <label class="f">Tarih<input type="date" name="day" value="${today()}" max="${today()}" min="${MIN_DATE}" required></label>
  <label class="f">Tür<select name="category">${EXP_CAT.map(c => `<option>${c}</option>`).join('')}</select></label>
  <label class="f exdesc">Açıklama<input name="description" required maxlength="500" placeholder="Ne için? ör. müşteri ziyareti taksi"></label>
  <label class="f">Tutar<span class="examt"><input name="amount" type="number" step="0.01" min="0.01" required inputmode="decimal"><select name="currency" aria-label="Para birimi">${EXP_CUR.map(c => `<option>${c}</option>`).join('')}</select></span></label>
  <label class="f">Proje / sipariş<input name="project" maxlength="120" placeholder="isteğe bağlı"></label>
  <label class="f">Fiş / fatura (foto veya PDF)<input name="file" type="file" accept="image/*,application/pdf"></label>
  <button type="button" class="btn sm exdel" title="Bu kalemi sil" aria-label="Bu kalemi sil">Kalemi sil</button></div>`;
async function viewExpense(){
  const me = S.profile.id;
  shell('masraf', `<div class="empty">Yükleniyor…</div>`);
  const { data } = await sb.from('expense_reports').select('*,expense_items(amount,currency)').eq('user_id', me).order('created_at', { ascending:false }).limit(50);
  const mine = data || [], ay = new Date().toLocaleDateString('tr-TR', { month:'long', year:'numeric' });
  shell('masraf', `<div class="pagehead"><div><h1>Masraf formu</h1><p class="lede">Şirket için kendi cebinden yaptığın harcamaları muhasebeye ilet. Her kalem için fişin/faturanın fotoğrafını ekle; telefondan doğrudan fotoğraf çekebilirsin. Formu yalnızca sen, Muhasebe ve yöneticiler görür.</p></div>${canAcc() ? '<a class="btn" href="#/masraf-liste">Tüm masraf formları</a>' : ''}</div>
    <form id="exf" class="panel" novalidate><h2>Yeni form</h2>
      <div class="grid g2"><label class="f">Form başlığı<input name="title" required maxlength="200" value="${esc(ay)} masrafları"></label>
        <label class="f">Not<input name="note" maxlength="2000" placeholder="isteğe bağlı, muhasebeye"></label></div>
      <p class="note" style="margin:0 0 4px">Gönderen: <b>${esc(S.profile.full_name || S.profile.email)}</b> — muhasebe formu bu adla görür.</p>
      <div id="exitems">${expItemHtml(0)}</div>
      <p style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button type="button" class="btn" id="exadd">+ Kalem ekle</button><span class="sub" id="extot"></span></p>
      <div class="err-box" id="exerr"></div>
      <button class="btn primary" type="submit" id="exsend">Muhasebeye gönder</button></form>
    <section class="mt"><h2>Gönderdiğim formlar</h2><div class="tablewrap">${mine.length ? `<table><thead><tr><th class="nosort">Tarih</th><th class="nosort">Başlık</th><th class="nosort num">Tutar</th><th class="nosort">Durum</th></tr></thead><tbody>
      ${mine.map(r => `<tr data-ex="${r.id}"><td style="white-space:nowrap">${fmtD(localYmd(r.created_at))}</td><td>${esc(r.title)}<div class="sub">${(r.expense_items || []).length} kalem${r.review_note ? ' · ' + esc(r.review_note) : ''}</div></td><td class="num">${sumByCur(r.expense_items)}</td><td>${expPill(r.status)}${r.paid_at ? `<div class="sub">${fmtD(r.paid_at)}</div>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Henüz form göndermedin.</div>'}</div></section>`);
  const box = q('#exitems'); let n = 1;
  const tot = () => { const its = qa('.exitem', box).map(el => ({ amount:+q('[name=amount]', el).value || 0, currency:q('[name=currency]', el).value })).filter(x => x.amount > 0); q('#extot').textContent = its.length ? 'Toplam: ' + sumByCur(its) : ''; };
  const bind = () => { qa('.exdel', box).forEach(b => b.onclick = () => { if (qa('.exitem', box).length > 1) { b.closest('.exitem').remove(); tot(); } else toast('En az bir kalem olmalı', true); });
    qa('[name=amount],[name=currency]', box).forEach(x => x.oninput = tot); };
  bind();
  q('#exadd').onclick = () => { box.insertAdjacentHTML('beforeend', expItemHtml(n++)); bind(); q('.exitem:last-child [name=description]', box).focus(); };
  qa('tr[data-ex]').forEach(tr => tr.onclick = () => location.hash = '#/masraf/' + tr.dataset.ex);
  q('#exf').onsubmit = async e => {
    e.preventDefault(); const err = q('#exerr'), btn = q('#exsend'); err.textContent = '';
    const f = new FormData(e.target), title = String(f.get('title') || '').trim();
    if (!title) { err.textContent = 'Form başlığı gir.'; return; }
    const els = qa('.exitem', box), items = [];
    for (const [k, el] of els.entries()) {
      const v = nm => q(`[name=${nm}]`, el).value.trim(), file = q('[name=file]', el).files[0];
      if (!v('day') || v('day') > today()) { err.textContent = `${k + 1}. kalem: geçerli bir tarih gir.`; return; }
      if (!v('description')) { err.textContent = `${k + 1}. kalem: açıklama yaz.`; return; }
      if (!(+v('amount') > 0)) { err.textContent = `${k + 1}. kalem: tutarı gir.`; return; }
      if (file && file.size > 30e6) { err.textContent = `${k + 1}. kalem: dosya çok büyük.`; return; }
      items.push({ day:v('day'), category:v('category'), description:v('description'), amount:+v('amount'), currency:v('currency'), project:v('project'), file });
    }
    if (!items.some(x => x.file) && !confirm('Hiçbir kaleme fiş/fatura eklemedin. Yine de gönderilsin mi?')) return;
    btn.disabled = true; btn.textContent = 'Gönderiliyor…';
    const uploaded = [];
    try {
      for (const [k, it] of items.entries()) {
        if (!it.file) continue;
        const fl = await shrinkReceipt(it.file), safe = fl.name.normalize('NFKD').replace(/[^\w.-]+/g, '_').slice(-80);
        if (fl.size > 6e6) throw new Error(`${k + 1}. kalemin dosyası 6 MB'tan büyük; daha küçük bir fotoğraf ya da PDF seçin.`);
        const path = `${me}/${Date.now()}-${k}-${safe}`;
        const { error } = await sb.storage.from('masraf').upload(path, fl, { contentType:fl.type || 'application/octet-stream', upsert:false });
        if (error) throw new Error(`${k + 1}. kalemin dosyası yüklenemedi: ${error.message}`);
        it.receipt_path = path; it.receipt_name = it.file.name; uploaded.push(path);
      }
      const { data: id, error } = await sb.rpc('expense_submit', { p:{ title, note:String(f.get('note') || ''), items:items.map(({ file, ...x }) => x) } });
      if (error) throw error;
      toast('Masraf formu muhasebeye gönderildi'); location.hash = '#/masraf/' + id;
    } catch (x) { if (uploaded.length) sb.storage.from('masraf').remove(uploaded).catch(() => {});
      err.textContent = dbErr(x); btn.disabled = false; btn.textContent = 'Muhasebeye gönder'; }
  };
}
async function openReceipt(path){
  const w = window.open('', '_blank');
  const { data, error } = await sb.storage.from('masraf').createSignedUrl(path, 300);
  if (error || !data) { w && w.close(); return toast('Dosya açılamadı: ' + (error ? error.message : ''), true); }
  if (w) w.location = data.signedUrl; else location.href = data.signedUrl;
}
async function viewExpenseDetail(id){
  shell(canAcc() ? 'masraf-liste' : 'masraf', `<div class="empty">Yükleniyor…</div>`);
  const { data: r } = await sb.from('expense_reports').select('*,expense_items(*)').eq('id', id).maybeSingle();
  if (!r) return shell('masraf', `<h1>Form bulunamadı</h1><p><a href="#/masraf">Masraf formuna dön</a></p>`);
  const its = (r.expense_items || []).sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id), own = r.user_id === S.profile.id, acc = canAcc();
  const nextSt = { gonderildi:['onaylandi', 'reddedildi'], onaylandi:['odendi', 'gonderildi'], reddedildi:['gonderildi'], odendi:[] }[r.status] || [];
  const canReview = acc && (!own || can('admin'));
  const act = st => `<button class="btn ${st === 'onaylandi' || st === 'odendi' ? 'primary' : st === 'reddedildi' ? 'danger' : ''}" data-ex="${st}">${{ onaylandi:'Onayla', reddedildi:'Reddet', odendi:'Ödendi olarak işaretle', gonderildi:'Onay bekliyor\'a geri al' }[st]}</button>`;
  shell(acc ? 'masraf-liste' : 'masraf', `<p><a href="${acc ? '#/masraf-liste' : '#/masraf'}">← ${acc ? 'Masraf formları' : 'Masraf formum'}</a></p>
    <div class="pagehead"><div><h1>${esc(r.title)}</h1><p class="lede">${esc(r.user_name || '')} · ${fmtDT(r.created_at)} · ${its.length} kalem · <b>${sumByCur(its)}</b></p></div><div>${expPill(r.status)}</div></div>
    ${r.note ? `<div class="banner" style="background:var(--soft)"><b>Not:</b> ${esc(r.note)}</div>` : ''}
    ${r.reviewed_by_name ? `<p class="note">${esc(EXP_ST[r.status])}: ${esc(r.reviewed_by_name)} · ${fmtDT(r.reviewed_at)}${r.paid_at ? ' · ödeme ' + fmtD(r.paid_at) : ''}${r.review_note ? ` — <i>${esc(r.review_note)}</i>` : ''}</p>` : ''}
    <div class="tablewrap"><table><thead><tr><th class="nosort">Tarih</th><th class="nosort">Tür</th><th class="nosort">Açıklama</th><th class="nosort">Proje</th><th class="nosort num">Tutar</th><th class="nosort">Fiş</th></tr></thead><tbody>
      ${its.map(i => `<tr style="cursor:default"><td style="white-space:nowrap">${fmtD(i.day)}</td><td>${esc(i.category)}</td><td>${esc(i.description)}</td><td>${esc(i.project || '')}</td><td class="num" style="white-space:nowrap">${fmtMoney(i.amount, i.currency)}</td><td>${i.receipt_path ? `<button class="btn sm" data-rc="${esc(i.receipt_path)}" title="${esc(i.receipt_name || '')}">Aç</button>` : '<span class="amber-txt">yok</span>'}</td></tr>`).join('')}
      <tr class="tfoot"><td colspan="4">Toplam</td><td class="num">${sumByCur(its)}</td><td></td></tr></tbody></table></div>
    ${acc ? `<section class="panel mt"><h2>Muhasebe</h2><div class="grid g2"><label class="f">Not <span class="hint">reddederken zorunlu; gönderen görür</span><input id="exnote" maxlength="500" value="${esc(r.review_note || '')}"></label>
      ${r.status === 'onaylandi' ? `<label class="f">Ödeme tarihi<input type="date" id="expaid" value="${today()}" max="${today()}"></label>` : ''}</div>
      <p style="display:flex;gap:8px;flex-wrap:wrap">${canReview ? nextSt.map(act).join('') || '<span class="sub">Ödenmiş form değiştirilemez.</span>' : '<span class="sub">Kendi masraf formunu inceleyemezsin; başka bir muhasebe çalışanı ya da yönetici inceler.</span>'}</p></section>` : ''}
    ${own && r.status === 'gonderildi' ? `<p class="mt"><button class="btn danger" id="exrm">Formu geri çek (sil)</button> <span class="sub">Muhasebe incelemeden önce geri çekebilirsin.</span></p>` : ''}`);
  qa('[data-rc]').forEach(b => b.onclick = () => openReceipt(b.dataset.rc));
  qa('[data-ex]').forEach(b => b.onclick = async () => {
    const st = b.dataset.ex, note = (q('#exnote') || {}).value || '';
    if (st === 'reddedildi' && !note.trim()) return toast('Reddetme nedenini Not alanına yaz', true);
    b.disabled = true;
    const { error } = await sb.rpc('expense_review', { p_id:id, p_status:st, p_note:note, p_paid:(q('#expaid') || {}).value || null });
    if (error) { b.disabled = false; return toast(dbErr(error), true); }
    toast('Form: ' + EXP_ST[st]); await loadExpPending(); viewExpenseDetail(id);
  });
  q('#exrm') && (q('#exrm').onclick = async e => {
    if (!e.target.dataset.ok) { e.target.dataset.ok = 1; e.target.textContent = 'Emin misin? Tekrar bas'; return; }
    const paths = its.map(i => i.receipt_path).filter(Boolean);
    const { error } = await sb.from('expense_reports').delete().eq('id', id);
    if (error) return toast(dbErr(error), true);
    if (paths.length) await sb.storage.from('masraf').remove(paths);
    toast('Form geri çekildi'); location.hash = '#/masraf';
  });
}
const expState = { st:'gonderildi', month:'', person:'' };
async function viewExpenseList(){
  shell('masraf-liste', `<div class="empty">Yükleniyor…</div>`);
  const { data } = await sb.from('expense_reports').select('*,expense_items(*)').order('created_at', { ascending:false }).limit(1000);
  const all = data || [], st = expState;
  const months = [...new Set(all.map(r => localYmd(r.created_at).slice(0, 7)))].sort().reverse(), people = [...new Set(all.map(r => r.user_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const rows = all.filter(r => (!st.st || r.status === st.st) && (!st.month || localYmd(r.created_at).startsWith(st.month)) && (!st.person || r.user_name === st.person));
  const items = rows.flatMap(r => (r.expense_items || []).map(i => ({ ...i, r })));
  const pend = all.filter(r => r.status === 'gonderildi'), appr = all.filter(r => r.status === 'onaylandi');
  const tabs = { gonderildi:'Onay bekleyen', onaylandi:'Onaylanan (ödenecek)', odendi:'Ödenen', reddedildi:'Reddedilen', '':'Tümü' };
  const mName = m => new Date(m + '-01T00:00:00').toLocaleDateString('tr-TR', { month:'long', year:'numeric' });
  shell('masraf-liste', `<div class="pagehead"><div><h1>Masraf formları</h1><p class="lede">Personelin gönderdiği masraf formları. Satıra tıklayınca kalemler ve fişler açılır; onay, ret ve ödeme oradan işaretlenir.</p></div><button class="btn" id="excsv">CSV indir (kalemler)</button></div>
    <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
      <div class="kpi"><div class="v">${pend.length}</div><div class="l">Onay bekleyen form</div><div class="d">${sumByCur(pend.flatMap(r => r.expense_items))}</div></div>
      <div class="kpi"><div class="v">${appr.length}</div><div class="l">Onaylı, ödenecek</div><div class="d">${sumByCur(appr.flatMap(r => r.expense_items))}</div></div>
      <div class="kpi"><div class="v">${rows.length}</div><div class="l">Listelenen form</div><div class="d">${sumByCur(items)}</div></div></div>
    <div class="toolbar"><div class="seg">${Object.entries(tabs).map(([k, v]) => `<button data-xs="${k}" class="${st.st === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>
    <div class="toolbar"><select id="xm" aria-label="Ay"><option value="">Tüm aylar</option>${months.map(m => `<option value="${m}" ${st.month === m ? 'selected' : ''}>${mName(m)}</option>`).join('')}</select>
      <select id="xp" aria-label="Kişi"><option value="">Tüm kişiler</option>${people.map(p => `<option ${st.person === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
    <div class="tablewrap">${rows.length ? `<table><thead><tr><th class="nosort">Tarih</th><th class="nosort">Kişi</th><th class="nosort">Başlık</th><th class="nosort num">Tutar</th><th class="nosort">Fiş</th><th class="nosort">Durum</th></tr></thead><tbody>
      ${rows.map(r => { const its = r.expense_items || [], miss = its.filter(i => !i.receipt_path).length;
        return `<tr data-ex="${r.id}"><td style="white-space:nowrap">${fmtD(localYmd(r.created_at))}</td><td>${esc(r.user_name || '')}</td><td>${esc(r.title)}<div class="sub">${its.length} kalem</div></td><td class="num" style="white-space:nowrap">${sumByCur(its)}</td><td>${miss ? `<span class="amber-txt">${miss} eksik</span>` : '<span class="sub">tam</span>'}</td><td>${expPill(r.status)}${r.paid_at ? `<div class="sub">${fmtD(r.paid_at)}</div>` : ''}</td></tr>`; }).join('')}
      </tbody></table>` : '<div class="empty">Bu filtrelerle form yok.</div>'}</div>`);
  qa('[data-xs]').forEach(b => b.onclick = () => { st.st = b.dataset.xs; viewExpenseList(); });
  q('#xm').onchange = e => { st.month = e.target.value; viewExpenseList(); };
  q('#xp').onchange = e => { st.person = e.target.value; viewExpenseList(); };
  qa('tr[data-ex]').forEach(tr => tr.onclick = () => location.hash = '#/masraf/' + tr.dataset.ex);
  q('#excsv').onclick = () => {
    const head = ['Form no', 'Gönderim', 'Kişi', 'Form', 'Durum', 'Masraf tarihi', 'Tür', 'Açıklama', 'Proje', 'Tutar', 'Para birimi', 'Fiş', 'Ödeme tarihi'];
    const lines = [head, ...items.map(i => [i.r.id, localYmd(i.r.created_at), i.r.user_name || '', i.r.title, EXP_ST[i.r.status], i.day, i.category, i.description, i.project || '', String(i.amount).replace('.', ','), i.currency, i.receipt_path ? 'var' : 'yok', i.r.paid_at || ''])]
      .map(x => x.map(c => `"${csvSafe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines], { type:'text/csv;charset=utf-8' })); a.download = `masraflar-${st.month || 'tum'}.csv`; a.click();
  };
}

// ---------------------------------------------------------------- ROL ÖNİZLEME (yalnız yönetici)
function viewRolePreview(){
  const pv = getPreview() || { roles:[], departments:[] }, R = Object.keys(ROLE_INFO).filter(k => k !== 'pending');
  shell('rol-onizleme', `<div class="pagehead"><div><h1>Rol önizleme</h1><p class="lede">Rolleri seç, Acrome ERP yazılımını o rollerdeki bir kişi nasıl görüyorsa öyle gör: menü, Bugün sayfası, butonlar ve düzenleme alanları seçilen rollere göre değişir. Yalnız arayüz değişir; veriler yönetici yetkinle okunur ve yaptığın kayıtlar gerçek olarak kaydedilir. Bu sayfa geliştirme sırasında kontrol içindir.</p></div></div>
    <section class="panel"><h2>Roller</h2><div class="rolechk">${R.map(k => `<label class="chk"><input type="checkbox" data-pr="${k}" ${pv.roles.includes(k) ? 'checked' : ''}> ${ROLES[k]}</label>`).join('')}</div>
      <h2 class="mt">Üretim bölümü <span class="sub" style="font-weight:400">· yalnız Üretim rolünde geçerli, boş = tüm aşamalar</span></h2>
      <div class="rolechk">${STG.map(([k, n]) => `<label class="chk"><input type="checkbox" data-pd="${k}" ${(pv.departments || []).includes(k) ? 'checked' : ''}> ${n}</label>`).join('')}</div>
      <p class="mt" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="pvgo">Bu rollerle gör</button>${S.profile._preview ? '<button class="btn" id="pvoff">Önizlemeyi kapat</button>' : ''}</p>
      <dl class="kv mt">${R.map(k => `<dt>${ROLES[k]}</dt><dd>${ROLE_INFO[k]}</dd>`).join('')}</dl></section>`);
  q('#pvgo').onclick = () => {
    const roles = qa('[data-pr]:checked').map(x => x.dataset.pr), departments = qa('[data-pd]:checked').map(x => x.dataset.pd);
    if (!roles.length) return toast('En az bir rol seç', true);
    try { localStorage.setItem(PV_KEY, JSON.stringify({ roles, departments })); } catch { return toast('Tarayıcı ayarı kaydetmeye izin vermiyor', true); }
    location.hash = '#/bugun'; location.reload();
  };
  q('#pvoff') && (q('#pvoff').onclick = () => { try { localStorage.removeItem(PV_KEY); } catch {} location.hash = '#/kullanicilar'; location.reload(); });
}

// ---------------------------------------------------------------- ÖDEME PLANI
const dealTotalOf = d => d.amount_usd; // plan, tahsilat ve rapor her siparişte USD tutardan
const FX_CACHE = {};
// TCMB döviz satış kuru, fx-rate fonksiyonundan; fonksiyon yoksa ya da hata verirse null (form elle kura düşer)
async function fxRate(cur, day){
  const k = cur + '|' + day; if (FX_CACHE[k]) return FX_CACHE[k];
  try { const { data, error } = await sb.functions.invoke('fx-rate', { body:{ currency:cur, date:day } });
    return error || !data || !(+data.usd_rate > 0) ? null : (FX_CACHE[k] = data); } catch { return null; }
}
const hasV = v => v != null && v !== '';
const fmtP = n => '%' + (+n).toLocaleString('tr-TR', { maximumFractionDigits:2 });
// satırda oran ya da tutar saklanır; tutar = yazılan tutar, yoksa toplam × oran
const payAmt = (p, tot) => hasV(p.amount) ? +p.amount : hasV(p.pct) && +tot ? Math.round(+tot * p.pct) / 100 : null;
const payPct = (p, tot) => hasV(p.pct) ? +p.pct : hasV(p.amount) && +tot > 0 ? p.amount / tot * 100 : null;
// sunucudaki save_deal_payments ile aynı kural: toplam tutar = sipariş tutarı (0,01 pay); tutar yoksa yalnız oran, toplam %100
const payCheck = (rows, tot, cur) => {
  tot = +tot || 0; if (!rows.length) return null;
  if (tot <= 0) { const pct = rows.reduce((t, p) => t + (+p.pct || 0), 0);
    return rows.some(p => hasV(p.amount)) ? { msg:'Sipariş tutarı girilmeden ödeme planına tutar yazılamaz; oran kullan.' }
      : Math.abs(pct - 100) > 0.01 ? { msg:`Oranların toplamı %100 olmalı (şu an ${fmtP(pct)}).` } : null; }
  const sum = rows.reduce((t, p) => t + (hasV(p.amount) ? +p.amount : tot * (+p.pct || 0) / 100), 0), diff = Math.round((sum - tot) * 100) / 100;
  return Math.abs(diff) > 0.01 ? { sum, diff, msg:`Plan toplamı (${fmtMoney(sum, cur)}) sipariş tutarını (${fmtMoney(tot, cur)}) tutmuyor: ${fmtMoney(Math.abs(diff), cur)} ${diff < 0 ? 'eksik' : 'fazla'}.` } : null;
};
const payState = p => p.received_at ? 'geldi' : p.due_date < today() ? 'gecikti' : 'bekliyor';
const payPill = p => ({ geldi:`<span class="pill st-shipped">Geldi · ${fmtD(p.received_at)}</span>`, gecikti:`<span class="pill st-lost">Gecikti · ${days(p.due_date, today())} gün</span>`, bekliyor:'<span class="pill st-pipeline">Bekleniyor</span>' })[payState(p)];
function payPanel(d){
  if (!canPay() || !['production', 'shipped'].includes(d.status)) return '';
  const ps = (S.payments || []).filter(p => p.deal_id === d.id).sort((a, b) => a.seq - b.seq), tot = dealTotalOf(d), chk = payCheck(ps, tot, 'USD');
  return `<section class="panel mt"><h2>Ödeme planı</h2>${ps.length ? `${chk ? `<div class="banner">${esc(chk.msg)}${can('sales', 'orders', 'admin') ? ` <a href="#/duzenle/${d.id}">Planı düzelt</a>` : ''}</div>` : ''}<div class="tablewrap"><table><thead><tr><th class="nosort">Tarih</th><th class="nosort num">Oran</th><th class="nosort num">Tutar</th><th class="nosort">Not</th><th class="nosort">Durum</th></tr></thead><tbody>
    ${ps.map(p => { const pc = payPct(p, tot), a = payAmt(p, tot); return `<tr style="cursor:default"><td>${fmtD(p.due_date)}</td><td class="num">${pc == null ? '—' : hasV(p.pct) ? fmtP(pc) : `<span class="sub">${fmtP(pc)}</span>`}</td><td class="num">${a == null ? '—' : hasV(p.amount) ? `<b>${fmtMoney(a, 'USD')}</b>` : fmtMoney(a, 'USD')}</td><td>${esc(p.note || '')}</td><td>${payPill(p)}</td></tr>`; }).join('')}
    </tbody></table></div><p class="note" style="margin:6px 0 0">Kalın tutar elle yazılmış, diğerleri sipariş tutarı × oran. Tahsilatı <a href="#/tahsilat">Tahsilat takibi</a> sayfasından işaretleyin.</p>`
    : `<p class="note" style="margin:0">Ödeme planı girilmemiş.${can('sales', 'orders', 'admin') ? ` <a href="#/duzenle/${d.id}">Düzenle</a> sayfasından ekleyin.` : ''}</p>`}</section>`;
}

const colState = { tab:'bekleyen', q:'' };
// paranın geldiğini işaretle / geri al (dt null)
async function payMark(id, dt){
  const { error } = await sb.rpc('deal_payment_mark', { p_id:id, p_date:dt }); if (error) { toast(dbErr(error), true); return false; }
  const sp = (S.payments || []).find(x => x.id === id); if (sp) sp.received_at = dt;
  toast(dt ? 'Tahsil edildi olarak işaretlendi' : 'Geri alındı'); return true;
}
// ödeme planı olmayan ya da tutarı tutmayan siparişler
function colWarn(all){
  const noPlan = (S.deals || []).filter(d => d.status === 'production' && !d.is_internal && !(S.payments || []).some(p => p.deal_id === d.id));
  const byDeal = {}; all.forEach(r => (byDeal[r.deal_id] = byDeal[r.deal_id] || []).push(r));
  const offPlan = Object.values(byDeal).map(rs => ({ r:rs[0], c:payCheck(rs.map(r => ({ pct:r.pct, amount: hasV(r.pct) ? null : r.amount })), rs[0].deal_total, rs[0].currency) })).filter(x => x.c); // sipariş tutarı sonradan değişmiş olabilir
  return `${noPlan.length ? `<details class="banner"><summary><b>${noPlan.length} üretimdeki siparişin ödeme planı yok</b></summary><ul style="margin:6px 0 0;padding-left:18px">${noPlan.map(d => `<li><a href="#/duzenle/${d.id}" class="mono">${esc(refNo(d))}</a> ${esc(custName(d))}</li>`).join('')}</ul></details>` : ''}
  ${offPlan.length ? `<details class="banner"><summary><b>${offPlan.length} siparişin ödeme planı sipariş tutarını tutmuyor</b></summary><ul style="margin:6px 0 0;padding-left:18px">${offPlan.map(x => `<li>${S.deals.some(d => d.id === x.r.deal_id) ? `<a href="#/duzenle/${x.r.deal_id}" class="mono">${esc(x.r.ref_no || '')}</a>` : `<span class="mono">${esc(x.r.ref_no || '')}</span>`} ${esc(x.r.customer || '')}: ${esc(x.c.msg)}</li>`).join('')}</ul></details>` : ''}`;
}
async function viewCollections(){
  if (yOn('tahsilat')) return yCollect();
  shell('tahsilat', '<h1>Tahsilat takibi</h1><p class="sub">Yükleniyor…</p>');
  const { data, error } = await sb.rpc('deal_payment_report');
  if (error) return shell('tahsilat', `<h1>Tahsilat takibi</h1><div class="banner">${esc(dbErr(error))}</div>`);
  const all = (data || []).filter(r => ['production', 'shipped'].includes(r.status) && !r.is_internal), T = today(), mo = T.slice(0, 7);
  const canMark = can('sales', 'orders', 'muhasebe', 'admin'), st = colState;
  const money = a => sumByCur(a.filter(r => r.amount != null).map(r => ({ currency:r.currency, amount:r.amount })));
  const open = all.filter(r => !r.received_at), late = open.filter(r => r.due_date < T);
  const in3 = addDays(T, 92);
  const draw = () => {
    const ql = st.q.toLocaleLowerCase('tr');
    const rows = all.filter(r => (st.tab === 'bekleyen' ? !r.received_at : st.tab === 'gecikmis' ? !r.received_at && r.due_date < T : st.tab === 'gelen' ? !!r.received_at : true)
      && (!ql || [r.ref_no, r.customer, r.description, r.note].join(' ').toLocaleLowerCase('tr').includes(ql)));
    const key = r => (st.tab === 'gelen' ? r.received_at : r.due_date).slice(0, 7);
    if (st.tab === 'gelen') rows.sort((a, b) => a.received_at < b.received_at ? 1 : -1);
    const groups = []; rows.forEach(r => { const k = key(r), g = groups[groups.length - 1]; if (g && g.k === k) g.rows.push(r); else groups.push({ k, rows:[r] }); });
    const ref = r => S.deals.some(d => d.id === r.deal_id) ? `<a href="#/kayit/${r.deal_id}" class="mono">${esc(r.ref_no || '')}</a>` : `<span class="mono">${esc(r.ref_no || '')}</span>`;
    q('#coltbl').innerHTML = rows.length ? `<table><thead><tr><th class="nosort">${st.tab === 'gelen' ? 'Geldiği gün' : 'Ödeme tarihi'}</th><th class="nosort">Sipariş</th><th class="nosort">Müşteri</th><th class="nosort num">Oran</th><th class="nosort num">Tutar</th><th class="nosort">Durum</th>${canMark ? '<th class="nosort"></th>' : ''}</tr></thead><tbody>
      ${groups.map(g => `<tr class="tfoot"><td colspan="4"><b>${MONTHS_LONG[+g.k.slice(5, 7) - 1]} ${g.k.slice(0, 4)}</b> · ${g.rows.length} ödeme</td><td class="num"><b>${money(g.rows)}</b></td><td colspan="${canMark ? 2 : 1}"></td></tr>
        ${g.rows.map(r => `<tr style="cursor:default"><td style="white-space:nowrap">${fmtD(st.tab === 'gelen' ? r.received_at : r.due_date)}${st.tab === 'gelen' ? `<div class="sub">vade ${fmtD(r.due_date)}</div>` : ''}</td>
          <td>${ref(r)}<div class="sub">${esc(r.description || '')}</div></td><td>${esc(r.customer || '')}${r.note ? `<div class="sub">${esc(r.note)}</div>` : ''}</td>
          <td class="num">${hasV(r.pct) ? fmtP(r.pct) : payPct(r, r.deal_total) == null ? '' : `<span class="sub">${fmtP(payPct(r, r.deal_total))}</span>`}</td><td class="num">${r.amount == null ? '<span class="sub">tutar yok</span>' : fmtMoney(r.amount, r.currency)}</td><td>${payPill(r)}${r.received_name ? `<div class="sub">${esc(r.received_name)}</div>` : ''}</td>
          ${canMark ? `<td style="white-space:nowrap">${r.received_at ? `<button type="button" class="linkbtn colundo" data-id="${r.id}">geri al</button>`
            : `<input type="date" class="coldt" data-id="${r.id}" value="${T}" max="${T}" min="${MIN_DATE}" aria-label="Paranın geldiği gün" style="min-height:28px;padding:2px 6px;font-size:12px;width:140px"> <button type="button" class="btn sm colok" data-id="${r.id}">Geldi</button>`}</td>` : ''}</tr>`).join('')}`).join('')}
      <tr class="tfoot"><td colspan="4">${rows.length} ödeme</td><td class="num"><b>${money(rows)}</b></td><td colspan="${canMark ? 2 : 1}"></td></tr></tbody></table>` : '<div class="empty">Bu görünümde ödeme yok.</div>';
    const mark = async (id, dt) => { if (await payMark(id, dt)) viewCollections(); };
    qa('.colok').forEach(b => b.onclick = () => { const dt = q(`.coldt[data-id="${b.dataset.id}"]`).value; if (!dt) return toast('Paranın geldiği günü seç', true); if (dt > T) return toast('Gelecek tarih olamaz', true); busy(b, () => mark(+b.dataset.id, dt)); });
    qa('.colundo').forEach(b => b.onclick = () => { if (confirmTwice(b, 'emin misin?')) busy(b, () => mark(+b.dataset.id, null)); });
  };
  shell('tahsilat', `<div class="pagehead"><div><h1>Tahsilat takibi</h1>
    <p class="lede">Siparişlerin ödeme planından: hangi tarihte ne kadar para gelecek, ne geldi. Tutarlar USD; USD dışı siparişlerde kayıttaki USD karşılığı (resmi kurla) kullanılır. Dahili siparişler hariç.</p></div>
    <div><button class="btn" id="colcsv">CSV indir</button></div></div>
  <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    <div class="kpi"><div class="v" style="font-size:18px">${money(late)}</div><div class="l">Gecikmiş</div><div class="d">${late.length} ödeme</div></div>
    <div class="kpi"><div class="v" style="font-size:18px">${money(open.filter(r => r.due_date.slice(0, 7) === mo && r.due_date >= T))}</div><div class="l">Bu ay beklenen</div><div class="d">bugünden ay sonuna</div></div>
    <div class="kpi"><div class="v" style="font-size:18px">${money(open.filter(r => r.due_date >= T && r.due_date <= in3))}</div><div class="l">Önümüzdeki 3 ay</div><div class="d">${open.filter(r => r.due_date >= T && r.due_date <= in3).length} ödeme</div></div>
    <div class="kpi"><div class="v" style="font-size:18px">${money(all.filter(r => (r.received_at || '').slice(0, 7) === mo))}</div><div class="l">Bu ay gelen</div><div class="d">${all.filter(r => (r.received_at || '').slice(0, 7) === mo).length} ödeme</div></div>
  </div>
  ${colWarn(all)}
  <div class="toolbar"><div class="seg" id="coltab">${[['bekleyen', 'Bekleyen'], ['gecikmis', 'Gecikmiş'], ['gelen', 'Gelenler'], ['tumu', 'Tümü']].map(([k, l]) => `<button type="button" data-t="${k}" class="${st.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <input type="search" id="colq" placeholder="Sipariş, müşteri, not ara" value="${esc(st.q)}" aria-label="Ara"></div>
  <div class="tablewrap" id="coltbl"></div>`);
  draw();
  qa('#coltab button').forEach(b => b.onclick = () => { st.tab = b.dataset.t; qa('#coltab button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  q('#colq').oninput = e => { st.q = e.target.value; draw(); };
  q('#colcsv').onclick = () => {
    const cols = [['Ödeme tarihi', r => r.due_date], ['Sipariş', r => r.ref_no], ['Müşteri', r => r.customer], ['Açıklama', r => r.description], ['Oran %', r => r.pct], ['Tutar', r => r.amount], ['Para birimi', r => r.currency], ['Not', r => r.note], ['Geldiği gün', r => r.received_at], ['İşaretleyen', r => r.received_name]];
    const cell = v => { v = csvSafe(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const txt = '﻿' + [cols.map(c => c[0]).join(';'), ...all.map(r => cols.map(c => cell(c[1](r))).join(';'))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type:'text/csv;charset=utf-8' })); a.download = `acrome-tahsilat-${T}.csv`; a.click();
  };
}

// dönem anahtarı: aylık 2026-03, çeyreklik 2026-Q1, yıllık 2026
const colKey = (dt, v) => !dt ? null : v === 'y' ? dt.slice(0, 4) : v === 'q' ? dt.slice(0, 4) + '-Q' + Math.ceil(+dt.slice(5, 7) / 3) : dt.slice(0, 7);
// beklenen = vadesi dönemde (gecikmiş: tahsil edilmemiş ve vadesi geçmiş), gelen = dönemde tahsil edilen
function colAgg(rows, v, year, T){
  const ys = rows.flatMap(r => [r.due_date, r.received_at]).filter(Boolean).map(d => +d.slice(0, 4));
  const keys = v === 'y' ? (ys.length ? Array.from({ length:Math.max(...ys) - Math.min(...ys) + 1 }, (_, i) => String(Math.min(...ys) + i)) : [String(year)])
    : v === 'q' ? [1, 2, 3, 4].map(i => year + '-Q' + i) : Array.from({ length:12 }, (_, i) => year + '-' + String(i + 1).padStart(2, '0'));
  const P = keys.map(k => ({ k, exp:0, paid:0, late:0, open:0, got:0, n:0 })), at = Object.fromEntries(P.map(p => [p.k, p]));
  rows.forEach(r => { const a = +r.amount || 0, e = at[colKey(r.due_date, v)], g = at[colKey(r.received_at, v)];
    if (e) { e.exp += a; e.n++; if (r.received_at) e.paid += a; else if (r.due_date < T) e.late += a; else e.open += a; }
    if (g) g.got += a; });
  return P;
}
const colLabel = (k, v) => v === 'm' ? MONTHS[+k.slice(5, 7) - 1] : v === 'q' ? k.slice(5) : k;
const colState2 = { v:'m', year:null, sel:null, data:null };
async function viewCollReport(again){
  const st = colState2;
  if (!again || !st.data) { // dönem/yıl değişince yeniden çekme
    shell('tahsilat-rapor', '<h1>Tahsilat raporu</h1><p class="sub">Yükleniyor…</p>');
    const { data, error } = await sb.rpc('deal_payment_report');
    if (error) return shell('tahsilat-rapor', `<h1>Tahsilat raporu</h1><div class="banner">${esc(dbErr(error))}</div>`);
    st.data = data || [];
  }
  const T = today(), data = st.data;
  const live = (data || []).filter(r => ['production', 'shipped'].includes(r.status) && !r.is_internal);
  const all = live.filter(r => r.currency === 'USD' && r.amount != null), other = live.filter(r => r.currency !== 'USD' && r.amount != null), noAmt = live.filter(r => r.amount == null); // eski USD dışı planlar grafiğe girmez, ayrı gösterilir
  const lateAll = all.filter(r => !r.received_at && r.due_date < T).reduce((t, r) => t + +r.amount, 0); // Tahsilat takibindeki Gecikmiş ile aynı: dönemden bağımsız
  const years = [...new Set([...all.flatMap(r => [r.due_date, r.received_at]).filter(Boolean).map(d => +d.slice(0, 4)), +T.slice(0, 4)])].sort();
  if (!years.includes(st.year)) st.year = +T.slice(0, 4);
  const P = colAgg(all, st.v, st.year, T), mMax = Math.max(1, ...P.map(p => Math.max(p.exp, p.got)));
  if (st.sel && !P.some(p => p.k === st.sel)) st.sel = null;
  const usd = n => fmtMoney(Math.round(n * 100) / 100, 'USD'), tot = f => P.reduce((t, p) => t + p[f], 0);
  const vName = { m:'Aylık', q:'Çeyreklik', y:'Yıllık' }, scope = st.v === 'y' ? 'tüm yıllar' : st.year;
  const selRows = st.sel ? all.filter(r => colKey(r.due_date, st.v) === st.sel || colKey(r.received_at, st.v) === st.sel).sort((a, b) => (a.due_date < b.due_date ? -1 : 1)) : [];
  const ref = r => S.deals.some(d => d.id === r.deal_id) ? `<a href="#/kayit/${r.deal_id}" class="mono">${esc(r.ref_no || '')}</a>` : `<span class="mono">${esc(r.ref_no || '')}</span>`;
  const selLabel = k => st.v === 'm' ? MONTHS_LONG[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4) : st.v === 'q' ? k.slice(5) + ' ' + k.slice(0, 4) : k;
  shell('tahsilat-rapor', `<div class="pagehead"><div><h1>Tahsilat raporu</h1>
    <p class="lede">Ödeme planlarından dönem dönem beklenen (vadesi o dönemde) ve gelen (o dönemde tahsil edilen) para, USD. Dahili siparişler hariç. Günlük işaretleme <a href="#/tahsilat">Tahsilat takibi</a> sayfasında.</p></div>
    <div><button class="btn" id="crcsv">CSV indir</button></div></div>
  <div class="toolbar"><div class="seg" id="crv">${Object.entries(vName).map(([k, l]) => `<button type="button" data-v="${k}" class="${st.v === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${st.v === 'y' ? '' : `<label class="f" style="width:120px">Yıl<select id="cry">${years.map(y => `<option ${y === st.year ? 'selected' : ''}>${y}</option>`).join('')}</select></label>`}</div>
  ${noAmt.length ? `<div class="banner">${noAmt.length} ödeme satırının tutarı yok (siparişte USD tutar girilmemiş); grafiğe, tabloya ve göstergelere katılmadı.</div>` : ''}
  ${other.length ? `<div class="banner">${other.length} ödeme satırı USD dışı para biriminde (eski kayıt): ${esc(sumByCur(other.map(r => ({ currency:r.currency, amount:r.amount }))))}. Grafiğe ve tabloya katılmadı.</div>` : ''}
  <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    <div class="kpi"><div class="v" style="font-size:18px">${usd(tot('exp'))}</div><div class="l">Beklenen</div><div class="d">vadesi ${scope} içinde</div></div>
    <div class="kpi"><div class="v" style="font-size:18px">${usd(tot('got'))}</div><div class="l">Gelen</div><div class="d">${scope} içinde tahsil edilen</div></div>
    <div class="kpi${lateAll ? ' alert' : ''}"><div class="v" style="font-size:18px">${usd(lateAll)}</div><div class="l">Gecikmiş (tüm zamanlar)</div><div class="d">bugüne kadar vadesi geçmiş, gelmemiş</div></div>
    <div class="kpi"><div class="v" style="font-size:18px">${usd(tot('open'))}</div><div class="l">Bekleyen</div><div class="d">vadesi gelmemiş</div></div>
  </div>
  <section class="panel"><h2>${vName[st.v]} beklenen ve gelen — ${scope}</h2>
    <p class="note" style="margin-top:-6px">Bir döneme tıklayınca o dönemin ödemeleri listelenir.</p>
    <div class="bars" style="height:220px;grid-template-columns:repeat(${P.length},minmax(0,1fr))">${P.map(p => `<button type="button" class="m" data-p="${p.k}" style="border:0;background:${st.sel === p.k ? 'var(--brand-soft)' : 'none'};cursor:pointer;border-radius:4px;padding:2px 0" title="${esc(selLabel(p.k))}: beklenen ${usd(p.exp)} (gecikmiş ${usd(p.late)}), gelen ${usd(p.got)}" aria-label="${esc(selLabel(p.k))}: beklenen ${usd(p.exp)}, gelen ${usd(p.got)}"><span style="font-size:11px;color:var(--muted)">${p.exp || p.got ? (Math.max(p.exp, p.got) >= 1000 ? Math.round(Math.max(p.exp, p.got) / 1000) + 'K' : Math.round(Math.max(p.exp, p.got))) : ''}</span><div class="pair"><div class="b" style="height:${p.exp / mMax * 100}%">${p.late ? `<div style="height:${p.late / p.exp * 100}%;background:var(--red);border-radius:2px 2px 0 0"></div>` : ''}</div><div class="b" style="height:${p.got / mMax * 100}%;background:var(--green)"></div></div><div class="lbl">${colLabel(p.k, st.v)}</div></button>`).join('')}</div>
    <div class="legend" style="margin-top:6px"><span><i style="background:var(--data)"></i>Beklenen (vadesi dönemde)</span><span><i style="background:var(--red)"></i>Bunun gecikmiş kısmı</span><span><i style="background:var(--green)"></i>Gelen (dönemde tahsil edilen)</span></div>
  </section>
  ${st.sel ? `<section class="mt"><h2>${esc(selLabel(st.sel))} ödemeleri <button type="button" class="linkbtn" id="crclr" style="font-size:13px;font-weight:400">kapat</button></h2>
    <div class="tablewrap">${selRows.length ? `<table><thead><tr><th class="nosort">Vade</th><th class="nosort">Geldiği gün</th><th class="nosort">Sipariş</th><th class="nosort">Müşteri</th><th class="nosort num">Tutar</th><th class="nosort">Durum</th></tr></thead><tbody>
      ${selRows.map(r => `<tr style="cursor:default"><td style="white-space:nowrap">${fmtD(r.due_date)}${colKey(r.due_date, st.v) === st.sel ? '' : '<div class="sub">başka dönem</div>'}</td><td style="white-space:nowrap">${r.received_at ? fmtD(r.received_at) : '—'}</td>
        <td>${ref(r)}<div class="sub">${esc(r.description || '')}</div></td><td>${esc(r.customer || '')}${r.note ? `<div class="sub">${esc(r.note)}</div>` : ''}</td><td class="num">${usd(+r.amount)}</td><td>${payPill(r)}</td></tr>`).join('')}
      </tbody></table>` : '<div class="empty">Bu dönemde ödeme yok.</div>'}</div></section>` : ''}
  <section class="mt"><h2>Dönem tablosu</h2><div class="tablewrap"><table><thead><tr><th class="nosort">Dönem</th><th class="nosort num">Ödeme</th><th class="nosort num">Beklenen</th><th class="nosort num">Bunun gelen</th><th class="nosort num">Gecikmiş</th><th class="nosort num">Bekleyen</th><th class="nosort num">Dönemde gelen</th></tr></thead><tbody>
    ${P.map(p => `<tr data-p="${p.k}" style="${st.sel === p.k ? 'background:var(--brand-soft)' : ''}"><td>${esc(selLabel(p.k))}</td><td class="num">${p.n || ''}</td><td class="num">${p.exp ? usd(p.exp) : ''}</td><td class="num">${p.paid ? usd(p.paid) : ''}</td><td class="num">${p.late ? `<span class="late-txt">${usd(p.late)}</span>` : ''}</td><td class="num">${p.open ? usd(p.open) : ''}</td><td class="num">${p.got ? usd(p.got) : ''}</td></tr>`).join('')}
    <tr class="tfoot"><td>Toplam</td><td class="num">${tot('n')}</td><td class="num">${usd(tot('exp'))}</td><td class="num">${usd(tot('paid'))}</td><td class="num">${usd(tot('late'))}</td><td class="num">${usd(tot('open'))}</td><td class="num">${usd(tot('got'))}</td></tr></tbody></table></div></section>`);
  qa('#crv button').forEach(b => b.onclick = () => { st.v = b.dataset.v; st.sel = null; viewCollReport(true); });
  q('#cry') && (q('#cry').onchange = e => { st.year = +e.target.value; st.sel = null; viewCollReport(true); });
  qa('[data-p]').forEach(b => b.onclick = () => { st.sel = st.sel === b.dataset.p ? null : b.dataset.p; viewCollReport(true); });
  q('#crclr') && (q('#crclr').onclick = () => { st.sel = null; viewCollReport(true); });
  q('#crcsv').onclick = () => {
    const n2 = v => String(Math.round(v * 100) / 100);
    const cols = [['Dönem', p => selLabel(p.k)], ['Ödeme sayısı', p => p.n], ['Beklenen USD', p => n2(p.exp)], ['Bunun gelen USD', p => n2(p.paid)], ['Gecikmiş USD', p => n2(p.late)], ['Bekleyen USD', p => n2(p.open)], ['Dönemde gelen USD', p => n2(p.got)]];
    const txt = '﻿' + [cols.map(c => c[0]).join(';'), ...P.map(p => cols.map(c => csvSafe(c[1](p))).join(';'))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type:'text/csv;charset=utf-8' })); a.download = `acrome-tahsilat-raporu-${st.v === 'y' ? 'yillik' : st.year + (st.v === 'q' ? '-ceyrek' : '-aylik')}.csv`; a.click();
  };
}

// ---------------------------------------------------------------- FORM
function viewForm(id){
  const ex = id ? S.deals.find(x => x.id === id) : null;
  if (id && !ex) return viewDetail(id);
  if (!can('sales','orders','admin','production')) return viewDetail(id);
  // Sipariş rolü tahsilat tablosunu okuyamaz; formdaki plan satırlarını deal_payment_plan işleviyle alır (alınmış satırlar kilitli gelir)
  if (id && !canPay() && canPayPlan() && !(S.planRows && S.planRows.deal === id)) return sb.rpc('deal_payment_plan', { p_deal:id }).then(r => {
    if (!location.hash.startsWith('#/duzenle/' + id)) return;      // yanıt gelene kadar sayfa değiştiyse eski sayfanın üstüne çizilmez
    S.planRows = { deal:id, rows:r.error ? [] : r.data || [], err:!!r.error }; viewForm(id); });
  const planErr = !!(id && !canPay() && canPayPlan() && S.planRows && S.planRows.err);   // plan okunamadıysa (işlev yok / hata) plan alanları kapalı, kayıt planı göndermez
  // kalite projesi (isteğe bağlı bağ): mevcut değer ve proje adları önce okunur; üretim rolü bu alanı görmez
  if (!(can('production') && !can('sales','orders','admin'))) {
    if (id && !(S.dealProj && S.dealProj.id === id)) return Promise.all([sb.from('deals').select('kys_project_id').eq('id', id).maybeSingle(), kysPNames().catch(() => {})]).then(([r]) => {
      if (!location.hash.startsWith('#/duzenle/' + id)) return; S.dealProj = { id, v:r.error ? null : (r.data || {}).kys_project_id ?? null }; viewForm(id); });
    if (!S.kysPN && !S.kysPNTried) { S.kysPNTried = true; return kysPNames().catch(() => {}).then(() => viewForm(id)); }
  }
  const convert = /siparis/.test(location.hash);
  const prodOnly = can('production') && !can('sales','orders','admin');
  const d = ex ? structuredClone(ex) : { status:'pipeline', stage:'qualify', currency:'USD', items:{}, lead_date: today() };
  if (convert) { d.status = 'waiting'; d.stage = 'won'; d.order_date = d.order_date || today(); }
  let kind = ['waiting','production','shipped'].includes(d.status) ? 'order' : 'opp', poFile = null;
  const cust = ex ? S.customers.find(c => c.id === ex.customer_id) : null;
  const payRow = () => ({ pct:'', amount:'', due_date:'', note:'' });
  d.pays = ex ? (canPay() ? (S.payments || []).filter(p => p.deal_id === ex.id) : (S.planRows && S.planRows.deal === ex.id ? S.planRows.rows.map(r => ({ ...r, deal_id:ex.id, received_at:r.locked ? '1970-01-01' : null })) : [])).sort((a, b) => a.seq - b.seq).map(p => ({ ...p, pct:p.pct ?? '', amount:p.amount ?? '' })) : [];
  const padPays = () => { if (canPayPlan() && !planErr && kind === 'order' && !d.pays.length) d.pays = [payRow(), payRow(), payRow()]; };
  padPays();
  const payFilled = () => d.pays.filter(p => p.received_at || hasV(p.pct) || hasV(p.amount) || p.due_date || p.note);
  const paySig = () => JSON.stringify(payFilled().map(p => [p.id || 0, hasV(p.amount) ? 'a' + +p.amount : 'p' + +p.pct, p.due_date, p.note || '']));
  const pays0 = paySig(); // plana dokunulmadıysa tutar farkı kaydı engellemez, yalnız uyarır
  const payNeeded = () => canPayPlan() && !planErr && kind === 'order' && (!ex || convert) && !d.is_internal; // eski siparişlerde zorunlu değil
  const dealTotal = () => +d.amount_usd || 0;
  // USD dışı tutar: kur TCMB'den (fx-rate) gelir; gelmezse elle kur kutusu açılır
  let fxForm = false; // F() aşağıda tanımlı; form kurulmadan d'den oku
  const fxDay = () => { const el = fxForm && F() && F().elements[kind === 'order' ? 'order_date' : 'lead_date']; return (el ? el.value : kind === 'order' ? d.order_date : d.lead_date) || today(); }; // change anında d henüz toplanmamış
  // cur/day: kurun ait olduğu para birimi ve sipariş günü (bayat kurla kayıt olmasın)
  const fx = { rate:ex && ex.fx_rate ? +ex.fx_rate : null, date:ex && ex.fx_date || null, src:ex && ex.fx_source || null, cur:ex ? ex.currency : null, day:fxDay(), busy:false, fail:false, seq:0 };
  const fx0day = fx.day;
  const fxByDate = () => !ex || !!ex.fx_rate || fx.seq > 0; // kursuz eski kayıtta yalnız tarih değişince kur çekilmez
  const fxLoad = async () => { const f = F(), cur = f.currency.value, day = fxDay(), my = ++fx.seq;
    if (cur !== fx.cur) f.rate.value = ''; // elle kur başka para birimine taşınmasın
    Object.assign(fx, { rate:null, date:null, src:null, cur, day, busy:true, fail:false }); onChange();
    const r = await fxRate(cur, day); if (my !== fx.seq || !F()) return;
    const m = +F().rate.value; // aynı para birimi için elle yazılmış kur varsa onunla devam
    Object.assign(fx, r ? { rate:+r.usd_rate, date:r.rate_date, src:'TCMB', busy:false } : { busy:false, fail:true, rate: m > 0 ? m : null, date: m > 0 ? day : null, src: m > 0 ? 'elle' : null }); onChange(); };
  // USD dışında orijinal tutar / para birimi (kurlu kayıtta tarih) değiştiyse geçerli kur şart
  const fxNeeded = () => d.currency !== 'USD' && (!ex || d.currency !== ex.currency || +d.amount_orig !== +ex.amount_orig || (fxByDate() && fxDay() !== fx0day));
  const fxValid = () => fx.rate > 0 && fx.cur === d.currency && (fx.src === 'elle' || fx.day === fxDay());

  const stageOpts = () => kind==='order' ? ['won'] : ['qualify','advance','closing','lost'];
  const statusOpts = () => kind==='order' ? (!ex || convert || ex.status === 'waiting' ? ['waiting'] : ['production','shipped']) : ['pipeline','lost','archived']; // bekleme → üretim yalnız Üretime al düğmesiyle
  const dis = f => prodOnly && !['planned_ship_date','ship_date','status','delay_reason'].includes(f) ? 'disabled' : '';
  const v = k => esc(d[k] ?? '');
  const dt = (k, label, hint) => `<label class="f">${label}${hint?` <span class="hint">${hint}</span>`:''}<input type="date" name="${k}" value="${v(k)}" min="${MIN_DATE}" max="${MAX_DATE}" ${dis(k)}><span class="err" data-e="${k}"></span></label>`;

  const html = () => `
  <p><a href="${ex?'#/kayit/'+ex.id:'#/kayitlar/all'}">← Vazgeç</a></p>
  <h1>${convert?'Fırsatı siparişe çevir':ex?'Kaydı düzenle':'Yeni kayıt'}</h1>
  <p class="lede">${prodOnly?'Üretim rolüyle yalnızca planlanan sevk, sevk tarihi, durum ve gecikme açıklamasını değiştirebilirsin.':'Kırmızı işaretli alanlar düzeltilmeden kayıt yapılamaz. Aynı kurallar veritabanında da uygulanır.'}</p>
  ${!ex ? `<div class="typepick"><button type="button" data-k="opp" class="${kind==='opp'?'on':''}"><b>Fırsat</b><span>Teklif aşamasındaki iş, PROS numarasıyla</span></button><button type="button" data-k="order" class="${kind==='order'?'on':''}"><b>Sipariş</b><span>Kazanılmış iş, ACRPO numarasıyla; önce Beklemede'ye düşer</span></button></div>`:''}
  ${ex && S.issues.some(i => i.deal_id === ex.id && !i.resolved) ? `<div class="banner"><b>Bu kayıtla ilgili açık uyarılar</b><ul style="margin:6px 0 8px;padding-left:18px">${S.issues.filter(i => i.deal_id === ex.id && !i.resolved).map(i=>`<li>${esc(i.message)}</li>`).join('')}</ul>
    <label style="display:flex;gap:6px;align-items:center;font-weight:600"><input type="checkbox" id="resolveIss" checked> Kaydedince bu uyarıları düzeltildi say</label></div>` : ''}
  ${ex ? liveIssuesFor(ex).map(c => `<div class="banner info">Otomatik kontrol: <b>${esc(c.title)}</b> — ${esc(c.fix)}</div>`).join('') : ''}
  <form id="df" class="form" novalidate><div>
    <section class="fs"><h2>Müşteri ve numaralar</h2>
      <div class="row r2">
        <label class="f">Müşteri<input type="text" name="customer" list="custlist" value="${esc(d.customer ?? cust?.name ?? '')}" autocomplete="off" ${dis('customer')} required><span class="hint">Listeden seç; listede yoksa yeni müşteri olarak eklenir</span><span class="err" data-e="customer"></span></label>
        <label class="f">Ülke<select name="country" ${dis('country')}><option value="">Seç…</option>${S.countries.map(c=>`<option value="${c.code}" ${d.country===c.code?'selected':''}>${esc(c.name)}</option>`).join('')}</select><span class="err" data-e="country"></span></label>
      </div>
      <datalist id="custlist">${S.customers.map(c=>`<option value="${esc(c.name)}">`).join('')}</datalist>
      <div class="row">
        <label class="f">PROS no <span class="hint">PROS-26-12</span><input type="text" name="opp_no" value="${v('opp_no')}" placeholder="PROS-26-…" ${dis('opp_no')}><span class="err" data-e="opp_no"></span></label>
        <label class="f">Sipariş no <span class="hint">ACRPO-550</span><input type="text" name="order_no" value="${v('order_no')}" placeholder="ACRPO-…" ${dis('order_no')}><span class="err" data-e="order_no"></span></label>
        <label class="f">Teklif no<input type="text" name="quote_no" value="${v('quote_no')}" ${dis('quote_no')}></label>
      </div>
      <div class="row r1"><label class="f">Açıklama<input type="text" name="description" value="${v('description')}" maxlength="300" ${dis('description')} required><span class="err" data-e="description"></span></label></div>
      <div class="row r2">
        <label class="f">Bayi / aracı<input type="text" name="reseller" value="${v('reseller')}" ${dis('reseller')}></label>
        <label class="f" style="flex-direction:row;align-items:center;gap:8px;margin-top:22px"><input type="checkbox" name="is_internal" ${d.is_internal?'checked':''} ${dis('is_internal')}> Dahili sipariş (Acrome içi, ciroya sayılmaz)</label>
      </div>
    </section>

    <section class="fs"><h2>Aşama ve tarihler</h2>
      <div class="row">
        <label class="f">Durum<select name="status" ${dis('status')}>${statusOpts().map(s=>`<option value="${s}" ${d.status===s?'selected':''}>${STATUSES[s]}</option>`).join('')}</select></label>
        <label class="f">Aşama<select name="stage" ${dis('stage')}>${stageOpts().map(s=>`<option value="${s}" ${d.stage===s?'selected':''}>${STAGES[s]}</option>`).join('')}</select></label>
        <span></span>
      </div>
      <div class="row">${kind==='opp' ? dt('lead_date','Fırsat girişi') + dt('expected_po_date','Beklenen PO tarihi') : dt('order_date','Sipariş tarihi')}${dt('requested_ship_date','İstenen sevk')}</div>
      ${kind==='order' && canPoAdd() ? `<div class="row r1"><div><div class="flab">Müşteri siparişi (PO) dosyası <span class="hint">PDF ya da fotoğraf, isteğe bağlı; kaydedince siparişe eklenir</span></div><div><label class="btn sm">Dosya seç<input type="file" id="pofile" accept="application/pdf,image/*" hidden></label> <span id="pofn" class="sub">${poFile ? esc(poFile.name) : ''}</span></div></div></div>` : ''}
      ${kind==='order' ? `<div class="row">${dt('planned_ship_date','Planlanan sevk','üretim doldurur')}${dt('ship_date','Sevk tarihi','gönderildiğinde')}<label class="f">Sevk ayı <span class="hint">gün bilinmiyorsa</span><input type="month" name="ship_month" value="${v('ship_month')}" min="2020-01" max="2035-12" ${dis('ship_month')}><span class="err" data-e="ship_month"></span></label></div>
      <div class="row r1"><label class="f">Gecikme açıklaması<input type="text" name="delay_reason" value="${v('delay_reason')}" ${dis('delay_reason')}></label></div>` : ''}
    </section>

    <section class="fs"><h2>Ürünler</h2><div class="prodgrid">
      ${Object.entries(CATS).map(([cat,cl]) => `<div class="cat">${cl}</div>` + S.products.filter(p=>p.category===cat && (p.active || (d.items||{})[p.code])).map(p => `<label>${esc(p.name)}<input type="number" min="0" max="1000" step="any" inputmode="decimal" name="item_${p.code}" value="${(d.items||{})[p.code]||''}" ${dis('items')} aria-label="${esc(p.name)} adedi"></label>`).join('')).join('')}
    </div><span class="err" data-e="items"></span>
      <div class="row r1" style="margin-top:8px"><label class="f">Diğer — ne satıldı? <span class="hint">plaka, yedek parça, proje… Diğer adediyle birlikte doldur</span><textarea name="other_note" maxlength="1000" ${dis('other_note')}>${v('other_note')}</textarea><span class="err" data-e="other_note"></span></label></div></section>

    <section class="fs"><h2>Tutar ve ödeme</h2>
      <div class="row r4">
        <label class="f">Para birimi<select name="currency" ${dis('currency')}>${CURRENCIES.map(c=>`<option ${d.currency===c?'selected':''}>${c}</option>`).join('')}</select></label>
        <label class="f orig">Orijinal tutar<input type="number" name="amount_orig" min="0" step="0.01" value="${v('amount_orig')}" ${dis('amount_orig')}><span class="err" data-e="amount_orig"></span></label>
        <label class="f" id="fxman" style="display:none">Kur (1 birim = ? USD)<input type="number" name="rate" min="0" step="0.000001" value="${fx.src === 'elle' && fx.rate ? esc(fx.rate) : ''}" ${dis('amount_orig')}><span class="err" data-e="rate"></span></label>
        <label class="f">Tutar (USD)<input type="number" name="amount_usd" step="0.01" value="${v('amount_usd')}" ${dis('amount_usd')}><span class="err" data-e="amount_usd"></span></label>
      </div>
      <p class="note orig" id="fxinfo" style="margin:-4px 0 10px"></p>
      <div class="row r2">
        <label class="f">SMD satış tutarı (USD)<input type="number" name="smd_sales_usd" min="0" step="0.01" value="${v('smd_sales_usd')}" ${dis('smd_sales_usd')}></label>
        <label class="f">Ödeme notu<input type="text" name="payment_terms" value="${v('payment_terms')}" placeholder="ör. akreditif, vade farkı, kur şartı" ${dis('payment_terms')}></label>
      </div>
      ${kind==='order' && planErr ? '<div class="banner">Ödeme planı okunamadı; plan alanları kapalı ve kayıt planı göndermez. Sayfayı yenileyip tekrar deneyin.</div>' : ''}
      ${kind==='order' && canPayPlan() && !planErr ? `<div style="margin:4px 0 12px"><div style="font-weight:600;font-size:13px;margin-bottom:6px">Ödeme planı <span class="hint">her satırda oran ya da tutar ve ödeme tarihi; toplam USD sipariş tutarına eşit olmalı</span></div>
        <div class="tablewrap"><table><thead><tr><th class="nosort">#</th><th class="nosort num">Oran %</th><th class="nosort num">Tutar (USD)</th><th class="nosort">Ödeme tarihi</th><th class="nosort">Not</th><th class="nosort"></th></tr></thead><tbody>
        ${d.pays.map((p, i) => p.received_at
          ? `<tr style="cursor:default"><td>${i + 1}</td><td class="num pay-pct" data-i="${i}"></td><td class="num pay-amt" data-i="${i}"></td><td>${fmtD(p.due_date)}</td><td>${esc(p.note || '')}<div class="sub ok-txt">${canPay() ? `Geldi · ${fmtD(p.received_at)}` : 'Değiştirilemez'}</div></td><td></td></tr>`
          : `<tr style="cursor:default"><td>${i + 1}</td>
            <td class="num"><input type="number" name="pay_pct_${i}" value="${esc(p.pct ?? '')}" min="0" max="100" step="0.01" inputmode="decimal" style="width:80px;text-align:right" aria-label="${i + 1}. ödeme oranı" ${dis('payments')}></td>
            <td class="num"><input type="number" name="pay_amt_${i}" value="${esc(p.amount ?? '')}" min="0" step="0.01" inputmode="decimal" style="width:120px;text-align:right" aria-label="${i + 1}. ödeme tutarı" ${dis('payments')}></td>
            <td><input type="date" name="pay_due_${i}" value="${esc(p.due_date || '')}" min="${MIN_DATE}" max="${MAX_DATE}" aria-label="${i + 1}. ödeme tarihi" ${dis('payments')}></td>
            <td><input type="text" name="pay_note_${i}" value="${esc(p.note || '')}" maxlength="200" placeholder="ör. ön ödeme" aria-label="${i + 1}. ödeme notu" ${dis('payments')}></td>
            <td>${prodOnly ? '' : `<button type="button" class="linkbtn paydel" data-i="${i}" aria-label="${i + 1}. satırı sil">sil</button>`}</td></tr>`).join('')}
        </tbody><tfoot><tr class="tfoot"><td>Toplam</td><td class="num" id="paysum"></td><td class="num" id="paytot"></td><td colspan="3" id="paydiff"></td></tr></tfoot></table></div>
        ${prodOnly ? '' : '<p style="margin:6px 0 0"><button type="button" class="btn sm" id="payadd">+ Satır ekle</button></p>'}<span class="err" data-e="payments"></span><div class="amber-txt" id="paywarn" style="font-size:13px"></div></div>` : ''}
      ${Array.isArray(S.kysPN) && !prodOnly ? `<div class="row r2"><label class="f">Kalite projesi <span class="hint">isteğe bağlı; çoğu standart satışta boş kalır, riskler panelinde projenin riskleri de bağlanır</span><select name="kys_project_id"><option value="">—</option>${S.kysPN.filter(pj => pj.status === 'aktif' || (S.dealProj && S.dealProj.v === pj.id)).map(pj => `<option value="${pj.id}" ${S.dealProj && S.dealProj.v === pj.id ? 'selected' : ''}>${esc(pj.code + ' · ' + kPName(pj))}</option>`).join('')}</select></label></div>` : ''}
      <div class="row r2">
        <label class="f">Detay<textarea name="details" ${dis('details')}>${v('details')}</textarea></label>
        <label class="f">Not<textarea name="notes" ${dis('notes')}>${v('notes')}</textarea></label>
      </div>
    </section></div>

    <aside class="sticky"><section class="fs"><h2>Kontrol listesi</h2><ul class="checklist" id="chk"></ul>
      <button class="btn primary" type="submit" style="width:100%;justify-content:center" id="save">${ex?'Değişiklikleri kaydet':'Kaydı oluştur'}</button>
      <p class="note" style="margin-top:10px">Kayıt sonrası değişiklik geçmişine kim ve ne zaman değiştirdi bilgisi yazılır.</p></section></aside>
  </form>`;

  const mount = () => {
    shell(ex ? 'kayitlar/'+ex.status : 'yeni', html());
    qa('[data-k]').forEach(b => b.onclick = () => { collect(); kind = b.dataset.k;
      if (kind==='order'){ d.status='waiting'; d.stage='won'; d.order_date = d.order_date || today(); } else { d.status='pipeline'; d.stage='qualify'; d.lead_date = d.lead_date || today(); }
      padPays(); mount(); if (d.currency !== 'USD') fxLoad(); });
    q('#payadd') && (q('#payadd').onclick = () => { collect(); d.pays.push(payRow()); mount(); });
    qa('.paydel').forEach(b => b.onclick = () => { collect(); d.pays.splice(+b.dataset.i, 1); mount(); });
    const f = q('#df');
    f.addEventListener('input', onChange); f.addEventListener('change', onChange);
    f.onsubmit = submit; fxForm = true;
    q('#pofile') && (q('#pofile').onchange = e => { poFile = e.target.files[0] || null; q('#pofn').textContent = poFile ? poFile.name : ''; });
    onChange();
    if (convert && !fx.seq && f.currency.value !== 'USD') fxLoad(); // siparişe çevirirken kur sipariş gününden
  };
  const F = () => q('#df');
  function collect(){
    const f = F(); if (!f) return;
    for (const el of f.elements) {
      if (!el.name || el.name === 'rate') continue;
      if (el.name.startsWith('item_')) { const c = el.name.slice(5); d.items = d.items || {}; if (el.value) d.items[c] = +el.value; else delete d.items[c]; continue; }
      const pm = /^pay_(pct|amt|due|note)_(\d+)$/.exec(el.name);
      if (pm) { const p = d.pays[+pm[2]]; if (p && !p.received_at) p[{ pct:'pct', amt:'amount', due:'due_date', note:'note' }[pm[1]]] = el.value.trim(); continue; }
      if (el.type === 'checkbox') d[el.name] = el.checked; else d[el.name] = el.value.trim();
    }
  }
  function normNo(el, re, prefix){
    let s = el.value.toUpperCase().replace(/\s+/g,' ').trim();
    if (prefix==='ACRPO') s = s.replace(/^ACRPO\s*-?\s*/,'ACRPO-').replace(/\s*-\s*/g,'-').replace(/ /g,'-');
    if (prefix==='PROS') s = s.replace(/^PROS\s*-?\s*/,'PROS-').replace(/[\s.]+/g,'-').replace(/-+/g,'-');
    if (s !== el.value) el.value = s;
  }
  function onChange(e){
    const f = F();
    if (e && e.target.name === 'order_no') normNo(e.target, RE_ORDER, 'ACRPO');
    if (e && e.target.name === 'opp_no') normNo(e.target, RE_OPP, 'PROS');
    if (e && e.target.name === 'customer') { const c = S.customers.find(x => x.name.toLocaleLowerCase('tr') === e.target.value.trim().toLocaleLowerCase('tr')); if (c && c.country && !f.country.value) f.country.value = c.country; }
    if (e && (e.target.name === 'status')) { if (f.status.value === 'lost') f.stage.value = 'lost'; else if (f.stage.value === 'lost' && kind==='opp') f.stage.value = 'closing'; }
    if (e && e.target.name === 'stage') { if (f.stage.value === 'lost') f.status.value = 'lost'; else if (f.status.value === 'lost') f.status.value = 'pipeline'; }
    const cur = f.currency.value;
    qa('.orig', f).forEach(l => l.style.display = cur === 'USD' ? 'none' : '');
    if (e && e.target.name === 'rate') Object.assign(fx, { rate: +e.target.value > 0 ? +e.target.value : null, date:fxDay(), src:'elle', cur, day:fxDay() });
    // istek burada, senkron başlar: bekleme durumu Enter'la gönderimden önce kurulur
    if (cur !== 'USD' && e && e.type === 'change' && (e.target.name === 'currency' || (['order_date', 'lead_date'].includes(e.target.name) && fxByDate()) || (e.target.name === 'amount_orig' && !fx.rate && !fx.busy && !fx.fail))) fxLoad();
    if (cur !== 'USD' && fx.rate && fx.cur === cur && f.amount_orig.value !== '') f.amount_usd.value = (Math.round(+f.amount_orig.value * fx.rate * 100) / 100).toFixed(2);
    if (cur !== 'USD' && !fx.rate && (fx.busy || fx.fail || fx.src)) f.amount_usd.value = ''; // kur yoksa eski USD tutarı kalmasın
    f.amount_usd.readOnly = cur !== 'USD';
    q('#fxman', f).style.display = cur !== 'USD' && (fx.fail || fx.src === 'elle') ? '' : 'none';
    const fr = n => (+n).toLocaleString('tr-TR', { maximumFractionDigits:6 });
    q('#fxinfo', f).textContent = cur === 'USD' ? '' : fx.busy ? 'TCMB kuru alınıyor…'
      : fx.rate ? `1 ${cur} = ${fr(fx.rate)} USD · ${fx.src === 'elle' ? 'elle girilen kur' : `TCMB döviz satış, ${fmtD(fx.date)} bülteni`}. USD tutarı orijinal tutar × kur.`
      : fx.fail ? 'TCMB kuru alınamadı; kuru elle gir.' : 'Bu kayıtta kur bilgisi yok. Orijinal tutar ya da para birimi değişirse kur TCMB\'den çekilir.';
    // oran ya da tutar: biri yazılınca diğeri boşalır, hesaplanan değer soluk (placeholder) görünür
    const pw = e && /^pay_(pct|amt)_(\d+)$/.exec(e.target.name);
    if (pw && e.target.value !== '') { const o = f.elements[`pay_${pw[1] === 'pct' ? 'amt' : 'pct'}_${pw[2]}`]; if (o) o.value = ''; }
    const errs = validate(false);
    if (q('#paysum', f)) { const tot = dealTotal(), rows = payFilled(), fx = v => Math.round(v * 100) / 100;
      d.pays.forEach((p, i) => { const pc = payPct(p, tot), a = payAmt(p, tot);
        if (p.received_at) { const tp = q(`.pay-pct[data-i="${i}"]`, f), ta = q(`.pay-amt[data-i="${i}"]`, f);
          if (tp) tp.textContent = pc == null ? '' : fmtP(pc); if (ta) ta.textContent = a == null ? '' : fmtMoney(a, 'USD'); return; }
        const ip = f.elements['pay_pct_' + i], ia = f.elements['pay_amt_' + i];
        if (ip) ip.placeholder = !hasV(p.pct) && pc != null ? String(fx(pc)) : '';
        if (ia) ia.placeholder = !hasV(p.amount) && a != null ? String(a) : ''; });
      const psum = rows.reduce((t, p) => t + (payPct(p, tot) || 0), 0), asum = rows.reduce((t, p) => t + (payAmt(p, tot) || 0), 0), c = payCheck(rows, tot, 'USD');
      q('#paysum', f).textContent = psum ? fmtP(psum) : '';
      q('#paytot', f).textContent = asum ? fmtMoney(asum, 'USD') : '';
      q('#paydiff', f).innerHTML = !rows.length ? '' : c ? `<span class="late-txt">${c.diff != null ? `${fmtMoney(Math.abs(c.diff), 'USD')} ${c.diff < 0 ? 'eksik' : 'fazla'}` : 'tutmuyor'}</span>` : tot ? `<span class="ok-txt">Sipariş tutarına eşit (${fmtMoney(tot, 'USD')})</span>` : '';
      q('#paywarn', f).textContent = c && !errs.payments ? `Sipariş tutarı değiştiği için ödeme planı tutmuyor (${c.msg}) Plana dokunmadan kaydedersen plan olduğu gibi kalır; düzeltmek için satırları güncelle.` : ''; }
  }
  function validate(show){
    collect();
    const f = F(), errs = {}, T = today();
    const custTxt = (d.customer||'').trim();
    const existingCust = S.customers.find(c => c.name.toLocaleLowerCase('tr') === custTxt.toLocaleLowerCase('tr'));
    if (custTxt.length < 2) errs.customer = 'Müşteri adı gir.';
    if (!d.country) errs.country = existingCust ? 'Ülke seç.' : 'Yeni müşteri için ülke zorunlu.';
    if ((d.description||'').length < 2) errs.description = 'Kısa bir açıklama yaz.';
    if (d.opp_no && !RE_OPP.test(d.opp_no)) errs.opp_no = 'Biçim: PROS-26-12 veya PROS-26-05-03';
    if (d.order_no && !RE_ORDER.test(d.order_no)) errs.order_no = 'Biçim: ACRPO-550, ACRPO-I27 veya ACRPO-488-SP1';
    if (d.order_no && S.deals.some(x => x.order_no === d.order_no && x.id !== d.id)) errs.order_no = 'Bu sipariş numarası başka bir kayıtta var.';
    if (d.opp_no && !d.order_no && S.deals.some(x => x.opp_no === d.opp_no && !x.order_no && x.id !== d.id)) errs.opp_no = 'Bu PROS numarası başka bir fırsatta var.';
    if (kind==='opp' && d.status==='pipeline' && !d.opp_no) errs.opp_no = 'Açık fırsat için PROS numarası zorunlu.';
    if (kind==='order' && !d.order_no && !d.is_internal) errs.order_no = 'Sipariş için ACRPO numarası zorunlu.';
    if (kind==='order' && !d.order_date) errs.order_date = 'Sipariş tarihi zorunlu.';
    for (const k of ['lead_date','order_date','expected_po_date','requested_ship_date','planned_ship_date','ship_date']) if (d[k] && (d[k] < MIN_DATE || d[k] > MAX_DATE)) errs[k] = `${MIN_DATE.slice(0,4)}–${MAX_DATE.slice(0,4)} arasında olmalı.`;
    if (d.requested_ship_date && d.order_date && d.requested_ship_date < d.order_date) errs.requested_ship_date = 'Sipariş tarihinden önce olamaz.';
    if (d.ship_date && d.order_date && d.ship_date < d.order_date) errs.ship_date = 'Sipariş tarihinden önce olamaz.';
    if (d.ship_date && d.ship_date > addDays(T,1)) errs.ship_date = 'Gelecek tarih olamaz; planlanan sevk alanını kullan.';
    if (d.status === 'shipped' && !d.ship_date && !d.ship_month) errs.ship_date = 'Gönderildi için sevk tarihi (ya da en azından sevk ayı) zorunlu.';
    if (d.status === 'shipped' && !d.ship_date && ex && ex.status !== 'shipped') errs.ship_date = 'Gönderildi durumuna geçerken sevk tarihi zorunlu (yalnız sevk ayı yetmez).'; // sunucudaki deals_validate kuralı
    if (d.ship_month && !/^20[2-3][0-9]-(0[1-9]|1[0-2])$/.test(d.ship_month)) errs.ship_month = 'Ay seç.';
    if (d.ship_date && d.ship_month && d.ship_date.slice(0,7) !== d.ship_month) errs.ship_month = 'Sevk tarihiyle aynı ay olmalı (ya da boş bırak).';
    if (d.amount_usd !== '' && d.amount_usd != null && (isNaN(+d.amount_usd) || Math.abs(+d.amount_usd) >= 1e7)) errs.amount_usd = '10 milyondan küçük olmalı (iade için eksi girilebilir).';
    if (d.currency !== 'USD' && !d.amount_orig) errs.amount_orig = `${d.currency} tutarını gir.`;
    else if (d.currency !== 'USD' && fx.busy) errs.rate = 'TCMB kuru alınıyor, bekle.';
    else if (d.currency !== 'USD' && fx.fail && !fx.rate) errs.rate = 'Kur alınamadı; 1 birimin USD karşılığını gir.';
    else if (fxNeeded() && !fxValid()) errs.rate = 'Tutar, para birimi ya da tarih değişti ama geçerli kur yok; kur alınmadan kaydedilmez.';
    const badQty = Object.entries(d.items||{}).find(([,q]) => isNaN(+q) || +q < 0 || +q > 1000 || Math.round(+q*100) !== +q*100);
    if (badQty) errs.items = `${prodName(badQty[0])}: adet 0–1000 arası olmalı.`;
    if (kind==='order' && !Object.keys(d.items||{}).length && !d.amount_usd) errs.items = 'Sipariş için en az bir ürün ya da tutar gir.';
    if ((d.items||{}).OTHER && !d.other_note) errs.other_note = 'Diğer adedi girildi; ne satıldığını yaz.';
    if (d.other_note && !(d.items||{}).OTHER) errs.other_note = 'Diğer notu yazıldı; Diğer adedini de gir.';
    if (kind === 'order') {
      const filled = payFilled(), c = filled.length && payCheck(filled, dealTotal(), 'USD');
      if (filled.some(p => !p.received_at && (!(hasV(p.amount) ? +p.amount > 0 && +p.amount < 1e7 : +p.pct > 0 && +p.pct <= 100) || !p.due_date || p.due_date < MIN_DATE || p.due_date > MAX_DATE))) errs.payments = 'Her dolu satırda oran (0–100) ya da tutar ve ödeme tarihi olmalı.';
      else if (c && (!ex || paySig() !== pays0)) errs.payments = c.msg;
      else if (!filled.length && payNeeded()) errs.payments = 'Sipariş için ödeme planını gir.';
    }

    qa('[data-e]', f).forEach(s => { const k = s.dataset.e; const m = errs[k]; s.textContent = show || f.dataset.tried ? (m||'') : '';
      const inp = f.elements[k] || f.elements['item_'+k]; if (inp && inp.setAttribute) inp.setAttribute('aria-invalid', !!(m && (show || f.dataset.tried))); });
    const checks = [
      ['Müşteri ve ülke', !errs.customer && !errs.country],
      [kind==='order'?'Sipariş numarası (benzersiz)':'PROS numarası (benzersiz)', !errs.order_no && !errs.opp_no],
      ['Açıklama', !errs.description],
      ['Tarihler tutarlı', !['lead_date','order_date','expected_po_date','requested_ship_date','planned_ship_date','ship_date'].some(k=>errs[k])],
      ['Ürün adetleri', !errs.items && !errs.other_note],
      ['Tutar ve para birimi', !errs.amount_usd && !errs.amount_orig && !errs.rate],
      ...(kind === 'order' && canPayPlan() && !planErr ? [['Ödeme planı', !errs.payments]] : []),
    ];
    q('#chk').innerHTML = checks.map(([t,ok]) => `<li class="${ok?'ok':(f.dataset.tried?'bad':'')}">${t}</li>`).join('') + (!existingCust && custTxt.length>=2 ? `<li class="ok">Yeni müşteri eklenecek: ${esc(custTxt)}</li>` : '');
    return errs;
  }
  async function submit(e){
    e.preventDefault(); const f = F(); f.dataset.tried = '1';
    const errs = validate(true);
    if (errs.rate && fxNeeded() && !fx.busy && !fx.fail) fxLoad(); // kur hiç istenmemişse şimdi iste
    if (Object.keys(errs).length) { toast(`${Object.keys(errs).length} alan düzeltilmeli`, true); const first = qa('[aria-invalid=true]', f)[0]; first && first.focus(); return; }
    const btn = q('#save'); btn.disabled = true; btn.textContent = 'Kaydediliyor…';
    const existingCust = S.customers.find(c => c.name.toLocaleLowerCase('tr') === d.customer.toLocaleLowerCase('tr'));
    const payload = {};
    for (const k of ['id','order_no','opp_no','country','description','stage','status','quote_no','lead_date','order_date','expected_po_date','requested_ship_date','planned_ship_date','ship_date','ship_month','details','delay_reason','payment_terms','notes','reseller','amount_usd','currency','amount_orig','smd_sales_usd','is_internal','other_note'])
      payload[k] = d[k] === '' ? null : d[k] ?? null;
    if (kind==='opp') { payload.order_date = d.order_date || null; }
    if (payload.currency === 'USD') payload.amount_orig = null;
    const hasFx = payload.currency !== 'USD' && fx.rate > 0 && fx.cur === payload.currency; // fx_* sütunları yoksa (SQL öncesi) save_deal bunları yok sayar
    Object.assign(payload, { fx_rate: hasFx ? fx.rate : null, fx_date: hasFx ? fx.date || fxDay() : null, fx_source: hasFx ? fx.src || 'elle' : null });
    payload.customer_id = existingCust ? existingCust.id : null;
    if (f.elements.kys_project_id && !prodOnly) payload.kys_project_id = f.elements.kys_project_id.value ? +f.elements.kys_project_id.value : null;
    const { data, error } = await sb.rpc('save_deal', { p_deal: payload, p_items: prodOnly ? null : (d.items||{}), p_customer_name: existingCust ? null : d.customer, p_customer_country: d.country || null });
    if (error) { btn.disabled = false; btn.textContent = ex ? 'Değişiklikleri kaydet' : 'Kaydı oluştur'; return toast(dbErr(error), true); }
    let payErr = null;
    if (kind === 'order' && !prodOnly && !planErr && paySig() !== pays0) {
      const rows = d.pays.map((p, i) => ({ ...p, seq:i + 1 })).filter(p => !p.received_at && (hasV(p.pct) || hasV(p.amount) || p.due_date))
        .map(p => ({ id:p.id || null, seq:p.seq, pct: hasV(p.amount) ? null : +p.pct, amount: hasV(p.amount) ? +p.amount : null, due_date:p.due_date, note:p.note || null }));
      payErr = (await sb.rpc('save_deal_payments', { p_deal:data, p_rows:rows })).error;
    }
    let poErr = null;
    if (kind === 'order' && poFile && canPoAdd()) { try { await putFile(poFile, REC.bucket, REC.table, 'd/' + data, { deal_id:data, kind:'po' }); } catch (x) { poErr = x; } }
    const ri = q('#resolveIss');
    if (ex && ri && ri.checked) { const ids = S.issues.filter(i => i.deal_id === ex.id && !i.resolved).map(i => i.id); if (ids.length) await sb.from('import_issues').update({ resolved:true }).in('id', ids); }
    S.planRows = null; S.dealProj = null;
    await loadAll().catch(() => {}); // kayıt yazıldı; yenileme hatası düğmeyi kilitli bırakmasın
    if (payErr) toast('Kayıt kaydedildi ama ödeme planı kaydedilemedi: ' + dbErr(payErr), true);
    else if (poErr) toast('Kayıt kaydedildi ama PO dosyası eklenemedi: ' + dbErr(poErr), true);
    else toast(ex ? 'Değişiklikler kaydedildi' : 'Kayıt oluşturuldu');
    location.hash = '#/kayit/' + data;
  }
  mount();
}

// ---------------------------------------------------------------- KAYNAK TABLOLAR
function viewSources(tab){
  const tabs = { musteriler:'Müşteriler', urunler:'Ürünler', ulkeler:'Ülkeler' };
  let body = '';
  if (tab === 'musteriler') {
    const agg = {}; S.deals.forEach(d => { const a = agg[d.customer_id] = agg[d.customer_id] || {n:0, won:0, amt:0, last:''}; a.n++; if (['waiting','production','shipped'].includes(d.status)) { a.won++; a.amt += +d.amount_usd||0; } const dt = d.order_date||d.lead_date||''; if (dt > a.last) a.last = dt; });
    body = `<div class="toolbar"><input type="search" id="sq" placeholder="Müşteri ara…" aria-label="Müşteri ara"></div>
    <div class="tablewrap"><table><thead><tr><th class="nosort">Müşteri</th><th class="nosort">Ülke</th><th class="nosort num">Kayıt</th><th class="nosort num">Sipariş</th><th class="nosort num">Toplam ciro</th><th class="nosort">Son hareket</th>${can('sales','orders','admin')?'<th class="nosort"></th>':''}</tr></thead>
    <tbody id="sb">${S.customers.map(c => { const a = agg[c.id]||{n:0,won:0,amt:0,last:''}; return `<tr data-n="${esc(c.name.toLocaleLowerCase('tr'))}" style="cursor:default"><td>${esc(c.name)}</td><td>${esc(ctryName(c.country))}</td><td class="num">${a.n}</td><td class="num">${a.won}</td><td class="num">${fmtUSD(a.amt)}</td><td>${fmtD(a.last)}</td>${can('sales','orders','admin')?`<td><button class="btn sm" data-ec="${c.id}">Düzenle</button></td>`:''}</tr>`; }).join('')}</tbody></table></div>`;
  } else if (tab === 'urunler') {
    body = `<p class="note">Yeni ürün kolonu eklemek için Excel'de sütun açmak yerine buraya ürün eklenir; tüm formlar ve raporlar otomatik güncellenir.</p>
    <div class="tablewrap"><table><thead><tr><th class="nosort">Kod</th><th class="nosort">Ad</th><th class="nosort">Grup</th><th class="nosort">Durum</th>${can('admin')?'<th class="nosort"></th>':''}</tr></thead><tbody>
    ${S.products.map(p => `<tr style="cursor:default"><td class="mono">${p.code}</td><td>${esc(p.name)}</td><td>${CATS[p.category]}</td><td>${p.active?'Aktif':'Pasif'}</td>${can('admin')?`<td><button class="btn sm" data-tp="${p.code}">${p.active?'Pasifleştir':'Aktifleştir'}</button></td>`:''}</tr>`).join('')}</tbody></table></div>
    ${can('admin')?`<form class="fs mt" id="pf" novalidate><h2>Ürün ekle</h2><div class="row r4">
      <label class="f">Kod <span class="hint">BÜYÜK_HARF</span><input name="code" type="text" required pattern="[A-Z0-9_]{2,20}"></label>
      <label class="f">Ad<input name="name" type="text" required></label>
      <label class="f">Grup<select name="category">${Object.entries(CATS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
      <label class="f">Sıra<input name="sort" type="number" value="50"></label></div><button class="btn primary">Ürünü ekle</button></form>`:''}`;
  } else {
    const used = new Set(S.deals.map(d=>d.country));
    body = `<div class="tablewrap"><table><thead><tr><th class="nosort">Kod</th><th class="nosort">Ülke</th><th class="nosort num">Kayıt</th></tr></thead><tbody>
    ${S.countries.map(c => `<tr style="cursor:default"><td class="mono">${c.code}</td><td>${esc(c.name)}</td><td class="num">${S.deals.filter(d=>d.country===c.code).length||''}</td></tr>`).join('')}</tbody></table></div>`;
  }
  shell('kaynaklar', `<div class="pagehead"><div><h1>Kaynak tablolar</h1><p class="lede">Formlardaki açılır listeler bu tablolardan gelir; böylece aynı müşteri, ülke ya da ürün farklı yazılamaz.</p></div></div>
    <div class="toolbar"><div class="seg">${Object.entries(tabs).map(([k,v])=>`<button data-st="${k}" class="${k===tab?'on':''}">${v}</button>`).join('')}</div></div>${body}`);
  qa('[data-st]').forEach(b => b.onclick = () => location.hash = '#/kaynaklar/' + b.dataset.st);
  const sq = q('#sq'); if (sq) sq.oninput = () => { const v = sq.value.toLocaleLowerCase('tr'); qa('#sb tr').forEach(r => r.style.display = r.dataset.n.includes(v) ? '' : 'none'); };
  qa('[data-ec]').forEach(b => b.onclick = () => editCustomer(+b.dataset.ec, b.closest('tr')));
  qa('[data-tp]').forEach(b => b.onclick = async () => { const p = S.products.find(x=>x.code===b.dataset.tp); const { error } = await sb.from('products').update({ active: !p.active }).eq('code', p.code); if (error) return toast(dbErr(error), true); S.stockLoaded = false; await loadAll(); viewSources('urunler'); });
  const pf = q('#pf'); if (pf) pf.onsubmit = async e => { e.preventDefault(); const f = new FormData(pf); const code = String(f.get('code')).trim().toUpperCase(), name = String(f.get('name')).trim();
    if (!/^[A-Z0-9_]{2,20}$/.test(code)) return toast('Kod 2–20 karakter, büyük harf/rakam/alt çizgi olmalı', true); if (name.length < 2) return toast('Ürün adı gir', true);
    const { error } = await sb.from('products').insert({ code, name, category: f.get('category'), sort: +f.get('sort')||50 }); if (error) return toast(dbErr(error), true); S.stockLoaded = false; await loadAll(); toast('Ürün eklendi'); viewSources('urunler'); };
}
function confirmInline(btn, label){ if (btn.dataset.c === '1') return true; btn.dataset.c = '1'; btn.textContent = 'Onayla'; toast(label); return false; }
function editCustomer(id, tr){
  const c = S.customers.find(x => x.id === id);
  tr.innerHTML = `<td><input type="text" value="${esc(c.name)}" id="cn"></td><td><select id="cc">${S.countries.map(k=>`<option value="${k.code}" ${c.country===k.code?'selected':''}>${esc(k.name)}</option>`).join('')}</select></td><td colspan="4">${can('admin')?`<label class="f" style="font-weight:500">Bu müşteriyi şununla birleştir<select id="cm"><option value="">—</option>${S.customers.filter(x=>x.id!==id).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label>`:''}</td><td style="white-space:nowrap"><button class="btn sm primary" id="cs">Kaydet</button> <button class="btn sm" id="cx">Vazgeç</button></td>`;
  q('#cx').onclick = () => viewSources('musteriler');
  q('#cs').onclick = async () => { const name = q('#cn').value.trim(); if (name.length < 2) return toast('Müşteri adı gir', true);
    const cm = q('#cm'); if (cm && cm.value) { const target = S.customers.find(x => x.id === +cm.value); if (!confirmInline(q('#cs'), `"${c.name}" kayıtları "${target.name}" altına taşınsın mı? Tekrar bas`)) return; return mergeCustomers(+cm.value, id, () => viewSources('musteriler')); }
    const { error } = await sb.from('customers').update({ name, country: q('#cc').value }).eq('id', id); if (error) return toast(dbErr(error), true); await loadAll(); toast('Müşteri güncellendi'); viewSources('musteriler'); };
}

// ---------------------------------------------------------------- VERİ KONTROLÜ
const fold = x => String(x||'').toLocaleLowerCase('tr').replace(/ı/g,'i').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]/g,'');
const CHECKS = [
  { id:'noship', title:'Gönderilmiş ama sevk tarihi de sevk ayı da yok', fix:'Sevk tarihini ya da en azından sevk ayını gir.', test: d => d.status==='shipped' && !d.ship_date && !d.ship_month, show: d => `İstenen sevk: ${fmtD(d.requested_ship_date)}` },
  { id:'noorderno', title:'Kazanılmış ama sipariş numarası yok', fix:'ACRPO numarasını gir.', test: d => d.stage==='won' && !d.order_no && !d.is_internal, show: d => d.notes ? esc(d.notes.split('\n').find(l=>/Excel sipariş no/.test(l))||'') : '' },
  { id:'noorderdate', title:'Siparişte sipariş tarihi yok', fix:'Sipariş tarihini gir.', test: d => ['waiting','production','shipped'].includes(d.status) && !d.order_date, show: () => '' },
  { id:'nocountry', title:'Ülke boş', fix:'Ülkeyi seç.', test: d => !d.country, show: () => '' },
  { id:'lostzero', title:'Kaybedilen fırsatta teklif tutarı yok', fix:'Teklif tutarını gir; kayıp tutarı ve kazanma oranı buna göre hesaplanır.', test: d => d.status==='lost' && !(+d.amount_usd), show: () => '' },
  { id:'reqbefore', title:'İstenen sevk, sipariş tarihinden önce', fix:'Tarihlerden birini düzelt.', test: d => d.requested_ship_date && d.order_date && d.requested_ship_date < d.order_date, show: d => `Sipariş ${fmtD(d.order_date)} · İstenen ${fmtD(d.requested_ship_date)}` },
  { id:'longlate', title:'Üretimde, istenen tarihten 60 günden fazla geçmiş', fix:'Gönderildiyse durumu güncelle; değilse yeni istenen tarihi gir.', test: d => d.status==='production' && d.requested_ship_date && days(d.requested_ship_date, today()) > 60, show: d => `${days(d.requested_ship_date, today())} gün gecikti` },
  { id:'stale', title:'12 aydan eski açık fırsat', fix:'Hâlâ açık mı? Değilse Kaybedildi ya da Arşiv yap.', test: d => d.status==='pipeline' && (d.lead_date||d.order_date) && days(d.lead_date||d.order_date, today()) > 365, show: d => `Giriş: ${fmtD(d.lead_date||d.order_date)}` },
  { id:'nodesc', title:'Açıklama yok', fix:'Kısa bir açıklama yaz.', test: d => !d.description || d.description==='(açıklama yok)', show: () => '' },
];
function liveIssuesFor(d){ return CHECKS.filter(c => c.test(d)); }
function dupCustomers(){
  const g = {}; S.customers.forEach(c => { const k = fold(c.name); if (k.length >= 2) (g[k] = g[k] || []).push(c); });
  return Object.values(g).filter(a => a.length > 1);
}
function liveProblemCount(){ return S.deals.reduce((n,d) => n + (liveIssuesFor(d).length ? 1 : 0), 0) + dupCustomers().length; }

function viewIssues(){
  const open = S.issues.filter(i => !i.resolved);
  const groups = CHECKS.map(c => [c, S.deals.filter(c.test)]).filter(([,a]) => a.length);
  const dups = dupCustomers();
  const dealCount = cid => S.deals.filter(d => d.customer_id === cid).length;
  const editable = can('sales','orders','admin','production');
  shell('uyarilar', `<div class="pagehead"><div><h1>Veri kontrolü</h1><p class="lede">Otomatik kontroller her açılışta yeniden hesaplanır: kaydı düzelttiğinde o satır listeden kendiliğinden düşer. Excel aktarım notları ise kayıt düzenlenip "düzeltildi" işaretlenince kapanır.</p></div></div>
  ${!groups.length && !dups.length && !open.length ? '<div class="panel empty">Açık sorun yok.</div>' : ''}
  ${groups.map(([c, arr]) => `<details class="panel" style="margin-bottom:12px" ${arr.length<=15?'open':''}><summary style="cursor:pointer;font-weight:650">${esc(c.title)} <span class="pill st-lost" style="margin-left:6px">${arr.length}</span><div class="note" style="font-weight:400">${esc(c.fix)}</div></summary>
    <div class="tablewrap mt"><table><tbody>${arr.map(d => `<tr data-id="${d.id}"><td class="mono" style="width:150px">${esc(refNo(d))}</td><td>${esc(custName(d))}<div class="sub">${esc(d.description)}</div></td><td class="sub">${c.show(d)}</td><td style="width:90px">${editable?`<a class="btn sm" href="#/duzenle/${d.id}">Düzelt</a>`:''}</td></tr>`).join('')}</tbody></table></div></details>`).join('')}
  ${dups.length ? `<details class="panel" style="margin-bottom:12px" open><summary style="cursor:pointer;font-weight:650">Aynı müşteri farklı yazılmış olabilir <span class="pill st-lost" style="margin-left:6px">${dups.length}</span><div class="note" style="font-weight:400">Birleştirince tüm siparişler seçilen kayda taşınır, diğer kayıt silinir.${can('admin')?'':' Birleştirmeyi yönetici yapabilir.'}</div></summary>
    <div class="tablewrap mt"><table><tbody>${dups.map(a => { const sorted = [...a].sort((x,y) => dealCount(y.id) - dealCount(x.id)); const keep = sorted[0];
      return `<tr style="cursor:default"><td>${sorted.map(c => `${esc(c.name)} <span class="sub">(${dealCount(c.id)} kayıt, ${esc(ctryName(c.country))})</span>`).join('<br>')}</td>
      <td style="width:260px">${can('admin') ? sorted.slice(1).map(c => `<button class="btn sm" data-merge="${keep.id}:${c.id}">"${esc(c.name)}" → "${esc(keep.name)}"</button>`).join(' ') : ''}</td></tr>`; }).join('')}</tbody></table></div></details>` : ''}
  ${open.length ? `<details class="panel" open><summary style="cursor:pointer;font-weight:650">Excel aktarım notları <span class="pill st-archived" style="margin-left:6px">${open.length}</span><div class="note" style="font-weight:400">Aktarırken otomatik düzeltilen ya da boş bırakılan alanlar. Kayıt doğruysa "Doğru" de.</div></summary>
  <div class="tablewrap mt"><table><tbody>
  ${open.map(i => { const d = S.deals.find(x => x.id === i.deal_id); return `<tr data-id="${i.deal_id}"><td class="mono" style="width:150px">${esc(d?refNo(d):i.record_key)}<div class="sub">${esc(d?custName(d):'')}</div></td><td>${esc(i.message)}</td><td style="width:170px;white-space:nowrap">${editable?`<a class="btn sm" href="#/duzenle/${i.deal_id}">Düzelt</a> <button class="btn sm" data-ok="${i.id}">Doğru</button>`:''}</td></tr>`; }).join('')}</tbody></table></div></details>` : ''}`);
  qa('tr[data-id]').forEach(tr => tr.onclick = e => { if (!e.target.closest('button,a')) location.hash = '#/kayit/' + tr.dataset.id; });
  qa('[data-ok]').forEach(b => b.onclick = async () => { const { error } = await sb.from('import_issues').update({ resolved:true }).eq('id', +b.dataset.ok); if (error) return toast(dbErr(error), true); S.issues.find(i=>i.id===+b.dataset.ok).resolved = true; viewIssues(); });
  qa('[data-merge]').forEach(b => b.onclick = () => mergeCustomers(...b.dataset.merge.split(':').map(Number), viewIssues, b));
}
async function mergeCustomers(keep, drop, after, btn){
  if (btn && btn.dataset.c !== '1') { btn.dataset.c = '1'; btn.textContent = 'Birleştirmeyi onayla'; return; }
  const { data, error } = await sb.rpc('merge_customers', { p_keep: keep, p_drop: drop });
  if (error) return toast(dbErr(error), true);
  await loadAll(); toast(`${data} kayıt birleştirildi`); after();
}

// ---------------------------------------------------------------- GEÇMİŞ
async function viewAudit(){
  shell('gecmis', `<div class="pagehead"><div><h1>Değişiklik geçmişi</h1><p class="lede">Son 200 değişiklik. Hangi alanın neyken neye değiştiği gösterilir.</p></div></div><div class="tablewrap" id="au"><div class="empty">Yükleniyor…</div></div>`);
  const { data, error } = await sb.from('audit_log').select('*').neq('changed_by', null).order('id', { ascending:false }).limit(200);
  if (error) { q('#au').innerHTML = `<div class="empty">${esc(dbErr(error))}</div>`; return; }
  const skip = new Set(['updated_at','updated_by','created_at','created_by']);
  const diff = r => { if (r.action !== 'UPDATE') return r.action === 'INSERT' ? 'Yeni kayıt' : 'Silindi'; const o = r.old_data||{}, n = r.new_data||{}; return Object.keys(n).filter(k => !skip.has(k) && JSON.stringify(o[k]) !== JSON.stringify(n[k])).map(k => `<b>${esc(k)}</b>: ${esc(o[k]??'—')} → ${esc(n[k]??'—')}`).join('<br>') || '—'; };
  const label = r => { const x = r.new_data || r.old_data || {}; if (r.table_name === 'deals') return esc(x.order_no || x.opp_no || '#'+x.id); if (r.table_name === 'deal_items') { const d = S.deals.find(y=>y.id===x.deal_id); return esc((d?refNo(d):'#'+x.deal_id) + ' · ' + prodName(x.product_code)); } return esc(x.name || x.id); };
  q('#au').innerHTML = data.length ? `<table><thead><tr><th class="nosort">Zaman</th><th class="nosort">Kişi</th><th class="nosort">Kayıt</th><th class="nosort">Değişiklik</th></tr></thead><tbody>${data.map(r => `<tr style="cursor:default"><td style="white-space:nowrap">${new Date(r.changed_at).toLocaleString('tr-TR')}</td><td>${esc(r.changed_by_email||'—')}</td><td>${label(r)}</td><td>${diff(r)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Henüz arayüzden yapılmış bir değişiklik yok.</div>';
}

// ---------------------------------------------------------------- KULLANICILAR
async function viewUsers(){
  const R = Object.keys(ROLE_INFO);
  shell('kullanicilar', `<div class="pagehead"><div><h1>Kullanıcılar</h1><p class="lede">@acrome.net adresiyle açılan her hesap erişimsiz başlar; siz rol verince açılır. Bir kişiye birden fazla rol verilebilir; yetkiler toplanır. Hiç rol seçilmezse erişim kapanır.</p></div></div>
  <div class="panel" style="margin-bottom:16px"><dl class="kv">${R.map(k => `<dt>${ROLES[k]}</dt><dd>${ROLE_INFO[k]}</dd>`).join('')}</dl></div>
  <div class="tablewrap" id="us"><div class="empty">Yükleniyor…</div></div>`);
  const { data, error } = await sb.from('profiles').select('*').order('created_at');
  if (error) { q('#us').innerHTML = `<div class="empty">${esc(dbErr(error))}</div>`; return; }
  const multi = data.length && Array.isArray(data[0].roles), dis = multi && 'kys_project_id' in data[0];   // dış izleyici sütunu veritabanında henüz yoksa rol sunulmaz
  const RU = R.filter(k => k !== 'dis_kalite' || dis), pj = dis ? (await sb.from('kys_projects').select('id,code,name,tag').order('code')).data || [] : [];
  q('#us').innerHTML = `<table><thead><tr><th class="nosort">Ad</th><th class="nosort">E-posta</th><th class="nosort">Kayıt</th><th class="nosort">Roller</th></tr></thead><tbody>${data.map(u => {
    const mine = u.id === S.profile.id, ur = userRoles(u);
    return `<tr style="cursor:default" data-u="${u.id}"><td>${esc(u.full_name||'')}</td><td>${esc(u.email)}</td><td style="white-space:nowrap">${fmtD(localYmd(u.created_at))}</td>
    <td>${multi ? `<div class="rolechk">${RU.map(k => `<label class="chk"><input type="checkbox" value="${k}" ${ur.includes(k)?'checked':''} ${mine?'disabled':''}> ${ROLES[k]}</label>`).join('')}</div>${mine ? '<div class="sub">Kendi rollerini değiştiremezsin</div>' : ''}
      ${dis ? `<label class="disprj sub" ${ur.includes('dis_kalite') ? '' : 'hidden'}>Göreceği proje: <select data-disprj aria-label="${esc(u.email)} göreceği proje"><option value="">Seçilmedi (hiçbir belge görünmez)</option>${pj.map(p => `<option value="${p.id}" ${u.kys_project_id === p.id ? 'selected' : ''}>${esc(p.code + ' · ' + (p.tag || p.name))}</option>`).join('')}</select></label>` : ''}
      ${Array.isArray(u.departments) ? `<div class="depchk"><span class="sub">Üretim bölümü:</span>${STG.map(([k, n]) => `<label class="chk"><input type="checkbox" data-dep="${k}" ${u.departments.includes(k)?'checked':''}> ${n}</label>`).join('')}<span class="sub">(boş = tüm aşamalar)</span></div>` : ''}`
      : `<select ${mine?'disabled':''} aria-label="${esc(u.email)} rolü">${Object.entries({ pending:ROLES.pending, viewer:ROLES.viewer, sales:ROLES.sales, production:ROLES.production, support:'Sipariş + Support', admin:ROLES.admin }).map(([k,v])=>`<option value="${k}" ${u.role===k?'selected':''}>${v}</option>`).join('')}</select>`}</td></tr>`; }).join('')}</tbody></table>
    ${multi ? '' : '<p class="note" style="padding:10px 12px;margin:0">Çoklu rol veritabanında henüz açılmadı; şimdilik tek rol seçilebiliyor.</p>'}`;
  qa('#us tr[data-u]').forEach(tr => {
    const id = tr.dataset.u;
    qa('input[data-dep]', tr).forEach(cb => cb.onchange = async () => {
      const departments = qa('input[data-dep]:checked', tr).map(x => x.dataset.dep);
      const { error } = await sb.from('profiles').update({ departments }).eq('id', id); if (error) return toast(dbErr(error), true);
      if (id === S.profile.id) S.profile.departments = departments;
      toast(departments.length ? 'Bölüm: ' + departments.map(stgName).join(', ') : 'Bölüm kaldırıldı (tüm aşamalar)'); });
    qa('input[type=checkbox]:not([data-dep])', tr).forEach(cb => cb.onchange = async () => {
      if (cb.checked) qa('input[type=checkbox]:checked:not([data-dep])', tr).forEach(x => { if (x !== cb && (cb.value === 'dis_kalite' || x.value === 'dis_kalite')) x.checked = false; });   // dış izleyici tek başına verilir
      const roles = qa('input[type=checkbox]:checked:not([data-dep])', tr).map(x => x.value), dp = q('.disprj', tr); if (dp) dp.hidden = !roles.includes('dis_kalite');
      const { error } = await sb.from('profiles').update({ roles }).eq('id', id); if (error) return toast(dbErr(error), true);
      toast(roles.length ? 'Roller: ' + roles.map(r => ROLES[r]).join(' + ') : 'Erişim kapatıldı'); });
    const dsel = q('[data-disprj]', tr);
    dsel && (dsel.onchange = async () => { const { error } = await sb.from('profiles').update({ kys_project_id:dsel.value ? +dsel.value : null }).eq('id', id); if (error) return toast(dbErr(error), true); toast(dsel.value ? 'Göreceği proje kaydedildi' : 'Proje kaldırıldı; belge görünmez'); });
    const sel = q('select:not([data-disprj])', tr);
    sel && (sel.onchange = async () => { const { error } = await sb.from('profiles').update({ role: sel.value }).eq('id', id); if (error) return toast(dbErr(error), true); toast('Rol güncellendi'); });
  });
}

function viewNewPassword(){
  shell('', `<h1>Yeni şifre belirle</h1><form id="np" class="fs" style="max-width:420px" novalidate><label class="f">Yeni şifre <span class="hint">en az 8 karakter</span><input type="password" name="pw" minlength="8" autocomplete="new-password"></label><p><button class="btn primary">Şifreyi kaydet</button></p></form>`);
  q('#np').onsubmit = async e => { e.preventDefault(); const pw = e.target.pw.value; if (pw.length < 8) return toast('Şifre en az 8 karakter olmalı', true); const { error } = await sb.auth.updateUser({ password: pw }); if (error) return toast(error.message, true); toast('Şifre güncellendi'); location.hash = '#/rapor'; };
}

// ---------------------------------------------------------------- İÇE AKTARMA (tek seferlik)
function viewImport(){
  shell('ice-aktar', `<h1>Excel verisini içe aktar</h1>
  <p class="lede">Claude'un Excel'den hazırladığı <b>acrome-import.json</b> dosyasını seç. Dosya yalnızca tarayıcından veritabanına gönderilir. İçe aktarma boş veritabanında bir kez çalışır.</p>
  <div class="fs" style="max-width:560px"><label class="f">Veri dosyası<input type="file" id="imf" accept=".json,application/json"></label>
  <p id="imi" class="note"></p><button class="btn primary" id="imb" disabled>İçe aktar</button></div>`);
  let data = null;
  q('#imf').onchange = async e => {
    const f = e.target.files[0]; data = null; q('#imb').disabled = true;
    try { data = JSON.parse(await f.text()); } catch { q('#imi').textContent = 'Dosya okunamadı: geçerli bir JSON değil.'; return; }
    if (!Array.isArray(data.deals)) { q('#imi').textContent = 'Bu dosya beklenen biçimde değil.'; data = null; return; }
    q('#imi').textContent = `${data.deals.length} kayıt, ${data.items.length} ürün kalemi, ${data.customers.length} müşteri, ${data.issues.length} uyarı bulundu.`;
    q('#imb').disabled = false;
  };
  q('#imb').onclick = async () => {
    const b = q('#imb'); b.disabled = true; b.textContent = 'Aktarılıyor…';
    const { data: res, error } = await sb.rpc('admin_import', { j: data });
    if (error) { b.disabled = false; b.textContent = 'İçe aktar'; return toast(dbErr(error), true); }
    await loadAll(); toast(`${res.deals} kayıt aktarıldı`); location.hash = '#/rapor';
  };
}

// ================================================================ SUPPORT
const SUP_STATUS = { new:'Yeni', ours:'Bizde', customer:'Müşteride', closed:'Kapandı' };
const SUP_STATUS_HINT = { new:'Henüz kimse cevap vermedi', ours:'Cevap / iş Acrome\'da', customer:'Müşteriden cevap bekleniyor', closed:'Çözüldü' };
const SUP_CAT = { support:'Teknik destek', sales:'Satış', admin:'İdari / ödeme', other:'Diğer' };
const SUP_PRIO = { low:'Düşük', normal:'Normal', high:'Yüksek' };
const SUP_SRC = { gmail:'E-posta', basecamp:'Basecamp', note:'Not', call:'Telefon', meet:'Meet' };
const tCode = t => t && t.code || (t ? '#' + t.id : '');   // SUP-00123; kod gelmeden önceki önbellekte #id
const supPill = st => `<span class="pill sp-${st}" title="${SUP_STATUS_HINT[st]||''}">${SUP_STATUS[st]||st}</span>`;
const supState = { tab:'ours', cat:'support', product:'', who:'', q:'', hits:null, sort:'act' };
let supPeople = null;

// kişinin bildirimleri (okunmamış sayısı + son 30)
async function loadNotifs(){
  const [n, nl] = await Promise.all([sb.from('support_notifications').select('id', { count:'exact', head:true }).is('read_at', null),
    sb.from('support_notifications').select('id,ticket_id,kind,title,link,created_at,read_at').order('created_at', { ascending:false }).limit(30)]);
  S.unread = n.error ? 0 : (n.count || 0); S.notifList = nl.error ? [] : (nl.data || []);
}
async function loadSupport(){
  const [{ data, error }, ss, st] = await Promise.all([sb.from('support_tickets')
    .select('id,code,subject,category,status,priority,product,customer_name,organization,country,contact_email,assignee,watchers,summary,resolution,tags,gmail_thread_ids,basecamp_urls,opened_at,last_activity_at,last_inbound_at,last_outbound_at,closed_at,created_at,updated_at,deal_id,deal_link_source,ai_updated_at')
    .order('last_activity_at', { ascending:false }).range(0, 4999),
    sb.from('support_sync_state').select('key,value,updated_at'), sb.from('support_settings').select('key,value'), loadNotifs()]);
  if (error) { S.tickets = S.tickets || []; S.supErr = error.message; return; }
  S.tickets = data; S.supErr = null;
  S.syncAt = Object.fromEntries((ss.data||[]).map(r => [r.key, r.updated_at])); S.syncVal = Object.fromEntries((ss.data||[]).map(r => [r.key, r.value || {}]));
  S.supSet = Object.fromEntries((st.data||[]).map(r => [r.key, r.value]));
}
// son senkron satırı: 14 saatten eskiyse uyarı (günde 2 çalışma: 09:30 / 16:30)
function syncLine(){
  const z = S.syncAt || {}, old = t => !t || (Date.now() - new Date(t)) > 14 * 36e5;
  const one = (k, label, hint) => `<span class="chip${old(z[k]) ? ' warn' : ''}" title="${old(z[k]) ? 'Gecikti' + (hint ? ': ' + hint : '') : 'Güncel'}"><i></i>${label} · ${z[k] ? fmtDT(z[k]) : '—'}${old(z[k]) ? ' · gecikti' : ''}</span>`;
  const m = (S.syncVal || {}).manual || {};
  const man = z.manual ? `<span class="sub" title="Şimdi güncelle düğmesiyle yapılan son okuma">Son elle güncelleme: ${fmtDT(z.manual)}${m.name ? ' · ' + esc(m.name) : ''}${m.yeni ? ` · ${m.yeni} yeni mesaj` : ''}</span>` : '';
  return `<div class="syncline">${one('gmail','Mailler en son okundu')}${one('basecamp_cards','Basecamp en son okundu','sunucu senkronu; bir sonraki çalışmada kaldığı yerden devam eder')}${man}</div>`;
}
async function people(){
  if (supPeople) return supPeople;
  const { data } = await sb.rpc('support_people');
  supPeople = data || []; return supPeople;
}
const personName = id => (supPeople||[]).find(p => p.id === id)?.name || '';
const ago = ts => {
  if (!ts) return '—';
  const d = Math.floor((Date.now() - new Date(ts)) / 864e5);
  return d <= 0 ? 'bugün' : d === 1 ? 'dün' : d < 30 ? d + ' gün önce' : d < 365 ? Math.floor(d/30) + ' ay önce' : Math.floor(d/365) + ' yıl önce';
};
const fmtDT = ts => ts ? new Date(ts).toLocaleString('tr-TR', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' }) : '—';
const daysSince = ts => ts ? Math.floor((Date.now() - new Date(ts)) / 864e5) : null;
// bekleme uyarısı: bizde ise müşteri mesajından beri, müşterideyse bizim cevaptan beri
function supWait(t){
  if (t.status === 'new' || t.status === 'ours') {
    const d = daysSince(t.last_inbound_at || t.opened_at);
    return d >= 2 ? { cls:'late-txt', txt:`${d} gündür cevap bekliyor` } : null;
  }
  if (t.status === 'customer') {
    const d = daysSince(t.last_outbound_at || t.last_activity_at);
    return d >= 7 ? { cls:'amber-txt', txt:`${d} gündür müşteride · takip et` } : null;
  }
  return null;
}
const dealNo = id => (S.deals.find(d => d.id === id) || {}).order_no || ('#' + id);
const canSup = () => can('support','admin');
const supOrgKey = t => { const d = (t.contact_email||'').split('@')[1]||''; const free = /^(gmail|hotmail|outlook|yahoo|icloud|live|163|qq)\./i.test(d); return { org: fold(String(t.organization||'').replace(/\(.*?\)/g,'')), dom: free ? '' : d.toLowerCase() }; };
// e-posta akışına göre durum: cevap bekliyor mu, cevaplandı mı, hiç mail yok mu
function mailState(t){
  const i = t.last_inbound_at, o = t.last_outbound_at;
  if (!i && !o) return { cls:'sub', txt:'Mail yok' };
  if (i && (!o || i > o)) { const d = daysSince(i); return { cls: t.status === 'closed' ? 'sub' : d >= 2 ? 'late-txt' : 'amber-txt', txt:`Müşteri yazdı, cevap yok${d?` · ${d} gün`:''}` }; }
  const d = daysSince(o); return { cls:'ok-txt', txt:`Cevaplandı${d?` · ${d} gün önce`:' · bugün'}` };
}
const supOpenCount = () => (S.tickets||[]).filter(t => t.category === 'support' && (t.status === 'new' || t.status === 'ours')).length;

// "Şimdi güncelle": mail (Apps Script) + Basecamp senkronunu hemen çalıştırır; 10 dakikada bir
const REFRESH_GAP = 10 * 60e3;
const refreshLeft = () => { const t = (S.syncAt || {}).manual; return t ? Math.max(0, new Date(t).getTime() + REFRESH_GAP - Date.now()) : 0; };
const refreshBtn = () => { const left = refreshLeft(), m = Math.ceil(left / 60e3);
  return `<button class="btn" id="srefresh" ${left ? 'disabled' : ''} title="${left ? `Son elle güncellemeden sonra 10 dakika beklenir; ${m} dk sonra basılabilir` : 'Support mailleri ve Basecamp kartları şimdi okunur (≈1 dk)'}">⟳ ${left ? `${m} dk sonra güncellenebilir` : 'Şimdi güncelle'}</button>`; };
async function runRefresh(btn){
  btn.disabled = true; btn.textContent = '⟳ Güncelleniyor… (≈1 dk)';
  const { data, error } = await sb.functions.invoke('support-refresh', { body:{} });
  if (error || !data || data.error) { toast('Güncellenemedi: ' + ((data && data.error) || (error && error.message) || 'bilinmeyen hata'), true); await loadSupport(); return viewSupport(); }
  if (data.wait) { toast(`Az önce güncellendi; ${Math.ceil(data.wait / 60)} dk sonra tekrar basılabilir`); await loadSupport(); return viewSupport(); }
  const fail = [!data.gmail.ok && 'mail' + (typeof data.gmail.body === 'string' ? ` (${data.gmail.body.slice(0, 80)})` : ''), !data.basecamp.ok && 'Basecamp'].filter(Boolean);
  toast(fail.length ? `Kısmen güncellendi; okunamayan: ${fail.join(', ')}` : `Güncellendi · ${data.yeni_mesaj ? data.yeni_mesaj + ' yeni mesaj' : 'yeni mesaj yok'}`, !!fail.length);
  await loadSupport(); viewSupport();
}
async function viewSupport(){
  if (yOn('support')) return ySupport();
  if (!S.tickets) await loadSupport();
  await people();
  const s = supState;
  const tabs = { ours:'Yeni + Bizde', customer:'Müşteride', open:'Tüm açık', closed:'Kapanan', all:'Tümü' };
  const T = S.tickets || [];
  const sup = T.filter(t => t.category === 'support');
  const mon = today().slice(0,7);
  const kOurs = sup.filter(t => t.status === 'new' || t.status === 'ours');
  const kLate = kOurs.filter(t => supWait(t));
  const kCust = sup.filter(t => t.status === 'customer');
  const kNewM = sup.filter(t => t.opened_at && localYmd(t.opened_at).slice(0,7) === mon);
  const kClosedM = sup.filter(t => t.closed_at && localYmd(t.closed_at).slice(0,7) === mon);
  const prods = [...new Set(T.map(t => t.product).filter(Boolean))];

  const draw = () => {
    const ql = s.q.trim().toLocaleLowerCase('tr');
    const hitMap = new Map((s.hits||[]).map(h => [h.ticket_id, h]));
    let rows = T.filter(t =>
      (s.cat === 'all' || t.category === s.cat) &&
      (s.tab === 'all' || (s.tab === 'open' ? t.status !== 'closed' : s.tab === 'ours' ? (t.status === 'ours' || t.status === 'new') : t.status === s.tab)) &&
      (!s.product || t.product === s.product) &&
      (!s.who || (s.who === 'me' ? (t.assignee === S.profile.id || (t.watchers||[]).includes(S.profile.id)) : s.who === 'none' ? !t.assignee : t.assignee === s.who)) &&
      (!ql || hitMap.has(t.id) || ('#' + t.id + ' ' + (t.code || '') + ' ' + [t.subject,t.customer_name,t.organization,t.country,t.contact_email,t.summary,t.resolution,(t.tags||[]).join(' '),prodName(t.product)].join(' ')).toLocaleLowerCase('tr').includes(ql)));
    if (ql && s.hits) rows.sort((a,b) => ((hitMap.get(b.id)?.rank)||0) - ((hitMap.get(a.id)?.rank)||0));
    else rows.sort((a,b) => s.sort === 'open' ? (b.opened_at||'').localeCompare(a.opened_at||'') : (b.last_activity_at||'').localeCompare(a.last_activity_at||''));
    q('#stbl').innerHTML = rows.length ? `<table><thead><tr><th class="nosort">Kod</th><th class="nosort">Konu</th><th class="nosort">Müşteri</th><th class="nosort">Ürün</th><th class="nosort">Durum</th><th class="nosort">Mail durumu</th><th class="nosort">Sorumlu</th><th class="nosort">Son hareket</th></tr></thead><tbody>
      ${rows.map(t => { const w = supWait(t), h = hitMap.get(t.id);
        return `<tr data-tid="${t.id}"><td class="mono">${esc(tCode(t))}</td>
        <td><b style="font-weight:600">${esc(t.subject)}</b>${t.priority==='high'?' <span class="pill sp-high">Acil</span>':''}
          ${t.summary?`<div class="sub clamp opt">${esc(t.summary)}</div>`:''}
          ${h && h.snippet ? `<div class="sub hit">… ${esc(h.snippet).replace(/&lt;&lt;/g,'<mark>').replace(/&gt;&gt;/g,'</mark>')} …</div>`:''}
          ${(t.tags||[]).length?`<div class="items opt">${t.tags.map(x=>`<span>${esc(x)}</span>`).join('')}</div>`:''}</td>
        <td>${esc(t.organization || t.customer_name || '—')}<div class="sub">${esc([t.organization?t.customer_name:'', t.country].filter(Boolean).join(' · '))}</div></td>
        <td>${t.product?esc(prodName(t.product)):'<span class="sub">—</span>'}</td>
        <td>${supPill(t.status)}${s.cat==='all'&&t.category!=='support'?`<div class="sub">${SUP_CAT[t.category]}</div>`:''}</td>
        <td><span class="${mailState(t).cls}" style="font-size:13px">${mailState(t).txt}</span>${t.deal_id?`<div class="sub">${esc(dealNo(t.deal_id))}</div>`:''}</td>
        <td>${esc(personName(t.assignee)) || '<span class="sub">—</span>'}${(t.watchers||[]).length ? `<div class="sub">+ ${(t.watchers||[]).map(personName).filter(Boolean).map(esc).join(', ')}</div>` : ''}</td>
        <td style="white-space:nowrap">${ago(t.last_activity_at)}${w?`<div class="sub ${w.cls}">${w.txt}</div>`:''}</td></tr>`; }).join('')}
      <tr class="tfoot"><td colspan="8">${rows.length} konu${ql?` · "${esc(s.q)}" araması${s.hits?' (mesaj içerikleri dahil)':''}`:''}</td></tr></tbody></table>`
      : `<div class="empty">${ql ? 'Aramayla eşleşen konu yok.' : 'Bu filtrelerle konu yok.'}</div>`;
    rowNav('#stbl tr[data-tid]', 'tid', 'support');
  };

  shell('support', `<div class="pagehead"><div><h1>Support</h1><p class="lede">support@acrome.net konuları, cevaplar ve notlar tek yerde. Yeni mailler otomatik eklenir; arama mail içeriklerinde de yapılır.</p>${syncLine()}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">${canSup() ? refreshBtn() : ''}<a class="btn" href="#/support-rapor">Rapor</a><button class="btn" id="scsv">CSV indir</button>${canSup()?'<a class="btn primary" href="#/support-yeni">Yeni konu</a>':''}</div></div>
    ${S.supErr ? `<div class="banner">Support verisi okunamadı: ${esc(S.supErr)}</div>` : ''}
    <div class="kpis">
      <div class="kpi ${kOurs.length?'alert':''}"><div class="v">${kOurs.length}</div><div class="l">Bizde bekleyen</div><div class="d">${kLate.length?kLate.length+' konu 2+ gündür bekliyor':'Geciken yok'}</div></div>
      <div class="kpi"><div class="v">${kCust.length}</div><div class="l">Müşteride</div><div class="d">${kCust.filter(t=>supWait(t)).length} konu takip bekliyor</div></div>
      <div class="kpi"><div class="v">${kNewM.length}</div><div class="l">Bu ay açılan</div><div class="d">Teknik destek</div></div>
      <div class="kpi"><div class="v">${kClosedM.length}</div><div class="l">Bu ay kapanan</div><div class="d">Toplam ${sup.length} destek konusu</div></div>
      <div class="kpi"><div class="v">${sup.filter(t=>t.status==='closed').length}</div><div class="l">Çözülen (tümü)</div><div class="d">${T.length} kayıt (tüm kategoriler)</div></div>
    </div>
    <div class="toolbar"><div class="seg">${Object.entries(tabs).map(([k,v])=>`<button data-st="${k}" class="${k===s.tab?'on':''}">${v}</button>`).join('')}</div></div>
    <div class="toolbar">
      <input type="search" id="sq" placeholder="Ara: müşteri, ürün, arıza, mail içeriği…" value="${esc(s.q)}" aria-label="Support ara" style="max-width:360px">
      <select id="sc" aria-label="Kategori"><option value="all">Tüm kategoriler</option>${Object.entries(SUP_CAT).map(([k,v])=>`<option value="${k}" ${s.cat===k?'selected':''}>${v}</option>`).join('')}</select>
      <select id="sp" aria-label="Ürün"><option value="">Tüm ürünler</option>${S.products.filter(p=>prods.includes(p.code)).map(p=>`<option value="${p.code}" ${s.product===p.code?'selected':''}>${esc(p.name)}</option>`).join('')}</select>
      <select id="sw" aria-label="Sorumlu"><option value="">Tüm sorumlular</option><option value="me" ${s.who==='me'?'selected':''}>Bana atananlar</option><option value="none" ${s.who==='none'?'selected':''}>Atanmamış</option>${supPeople.map(p=>`<option value="${p.id}" ${s.who===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select>
      <select id="so" aria-label="Sıralama"><option value="act" ${s.sort==='act'?'selected':''}>Son harekete göre</option><option value="open" ${s.sort==='open'?'selected':''}>Açılış tarihine göre</option></select>
    </div><div class="tablewrap" id="stbl"></div>`);
  qa('[data-st]').forEach(b => b.onclick = () => { s.tab = b.dataset.st; viewSupport(); });
  let h;
  q('#sq').oninput = e => {
    s.q = e.target.value; s.hits = null; draw(); clearTimeout(h);
    if (s.q.trim().length >= 2) h = setTimeout(async () => {
      const qq = s.q; const { data, error } = await sb.rpc('support_search', { q: qq });
      if (!error && qq === s.q) { s.hits = data; draw(); }
    }, 350);
  };
  q('#sc').onchange = e => { s.cat = e.target.value; draw(); };
  q('#sp').onchange = e => { s.product = e.target.value; draw(); };
  q('#sw').onchange = e => { s.who = e.target.value; draw(); };
  q('#so').onchange = e => { s.sort = e.target.value; draw(); };
  q('#srefresh') && (q('#srefresh').onclick = e => runRefresh(e.currentTarget));
  q('#scsv').onclick = () => {
    const cols = ['id','subject','category','status','product','customer_name','organization','country','contact_email','assignee','opened_at','last_activity_at','closed_at','summary','resolution','tags'];
    const val = (t,c) => c === 'assignee' ? personName(t.assignee) : c === 'tags' ? (t.tags||[]).join('; ') : t[c] ?? '';
    const body = [cols.join(','), ...T.map(t => cols.map(c => `"${String(val(t,c)).replace(/"/g,'""')}"`).join(','))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + body], { type:'text/csv' })); a.download = `acrome-support-${today()}.csv`; a.click();
  };
  draw();
  if (s.q.trim().length >= 2 && !s.hits) q('#sq').dispatchEvent(new Event('input'));
}

async function viewTicket(id){
  if (!S.tickets) await loadSupport();
  await people();
  shell('support', `<div class="empty">Yükleniyor…</div>`);
  const [tr, mr, er] = await Promise.all([
    sb.from('support_tickets').select('*').eq('id', id).maybeSingle(),
    sb.from('support_messages').select('id,source,direction,from_name,from_email,to_emails,sent_at,subject,body,url,attachments,created_by').eq('ticket_id', id).order('sent_at'),
    sb.from('support_events').select('*').eq('ticket_id', id).order('at'),
  ]);
  const t = tr.data;
  if (tr.error || !t) return shell('support', `<h1>Konu bulunamadı</h1><p><a href="#/support">Support listesine dön</a></p>`);
  const msgs = mr.data || [], evs = (er.data || []).filter(e => e.kind !== 'created');
  const sugg = t.deal_id ? [] : ((await sb.from('support_deal_suggestions').select('deal_id,score,reason').eq('ticket_id', id).order('score', { ascending:false })).data || []);
  sb.from('support_notifications').update({ read_at: new Date().toISOString() }).eq('ticket_id', id).is('read_at', null).then(r => { if (!r.error && S.unread) loadSupport(); });
  const idx = S.tickets.findIndex(x => x.id === id); if (idx >= 0) S.tickets[idx] = { ...S.tickets[idx], ...t };

  const evText = e => e.kind === 'status' ? `Durum: ${SUP_STATUS[e.old_value]||e.old_value||'—'} → <b>${SUP_STATUS[e.new_value]||e.new_value}</b>`
    : e.kind === 'assignee' ? `Sorumlu: ${esc(e.old_value||'—')} → <b>${esc(e.new_value||'—')}</b>`
    : e.kind === 'watchers' ? `İlgili kişiler: ${esc(e.old_value||'—')} → <b>${esc(e.new_value||'—')}</b>`
    : e.kind === 'merged' ? `Birleştirildi: ${esc(e.old_value)} "${esc(e.new_value||'')}"`
    : e.kind === 'category' ? `Kategori: ${SUP_CAT[e.old_value]||e.old_value} → <b>${SUP_CAT[e.new_value]||e.new_value}</b>` : esc(e.kind);
  const items = [...msgs.map(m => ({ at:m.sent_at, m })), ...evs.map(e => ({ at:e.at, e }))].sort((a,b) => b.at.localeCompare(a.at));
  const who = m => m.direction === 'in' ? 'Müşteri' : m.direction === 'out' ? 'Acrome' : SUP_SRC[m.source] || 'Dahili';
  const mine = m => canSup() && (['note','call','meet'].includes(m.source) || m.source === 'gmail' && m.direction === 'internal') && (m.created_by === S.profile.id || can('admin'));
  const msgHtml = m => {
    const long = (m.body||'').length > 900;
    return `<article class="msg msg-${m.direction} src-${m.source}">
      <header><span class="who">${who(m)}</span> <b>${esc(m.from_name || m.from_email || personName(m.created_by) || '')}</b>
        ${m.from_email && m.from_name ? `<span class="sub">&lt;${esc(m.from_email)}&gt;</span>` : ''}
        <span class="when">${fmtDT(m.sent_at)} · ${SUP_SRC[m.source]||m.source}${m.source === 'gmail' && m.direction !== 'internal' ? ` · ${gmailLink(m.url, m.subject || t.subject, m.sent_at)}` : m.url ? ` · <a href="${esc(safeUrl(m.url))}" target="_blank" rel="noopener">aç ↗</a>` : ''}
        ${mine(m)?` · <button class="linkbtn" data-delm="${m.id}">sil</button>`:''}</span></header>
      ${m.to_emails ? `<div class="sub">Kime: ${esc(m.to_emails)}</div>` : ''}
      <div class="body ${long?'clip':''}">${esc(m.body || '(boş)')}</div>
      ${long ? '<button class="linkbtn more">Tamamını göster</button>' : ''}
      ${(m.attachments||[]).length ? `<div class="items" style="margin-top:6px">${m.attachments.map(a => `<span>📎 ${esc(a.name||a)}</span>`).join('')}</div>` : ''}
    </article>`;
  };
  const myKey = supOrgKey(t);
  const hist = (S.tickets||[]).filter(h => h.id !== t.id && h.category !== 'other' && (() => { const k = supOrgKey(h); return (myKey.org && myKey.org.length > 3 && k.org === myKey.org) || (myKey.dom && k.dom === myKey.dom); })())
    .sort((a,b) => (b.product===t.product) - (a.product===t.product) || b.opened_at.localeCompare(a.opened_at));
  const opt = (o, v, blank) => (blank?`<option value="">${blank}</option>`:'') + Object.entries(o).map(([k,l]) => `<option value="${k}" ${v===k?'selected':''}>${l}</option>`).join('');
  const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0,16); };

  shell('support', `
  <p><a href="#/support">← Support listesi</a></p>
  <div class="pagehead"><div><h1>${esc(t.subject)}</h1>
    <p class="lede"><span class="mono">${esc(tCode(t))}</span> · ${esc([t.organization, t.customer_name, t.country].filter(Boolean).join(' · ') || 'Müşteri belirtilmemiş')} · açıldı ${fmtD(t.opened_at.slice(0,10))}</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${supPill(t.status)}
      ${!canSup()?'':t.status!=='closed'?`<button class="btn primary" id="tclose">Kapat</button>`:`<button class="btn" id="treopen">Yeniden aç</button>`}
      ${can('admin')?`<button class="btn danger" id="tdel">Sil</button>`:''}</div></div>
  <div class="grid sup-grid">
    <div>
      ${aiPanel(t, msgs.length)}
      ${t.summary ? `<section class="panel mt"><h2>Özet</h2><p style="margin:0;white-space:pre-wrap">${esc(t.summary)}</p>${t.resolution?`<h2 class="mt">Çözüm</h2><p style="margin:0;white-space:pre-wrap">${esc(t.resolution)}</p>`:''}</section>` : ''}
      <section class="panel mt"><h2>Zaman çizelgesi <span class="sub">(${msgs.length} mesaj · en yeni üstte)</span></h2>
        <div class="timeline">${items.length ? items.map(x => x.m ? msgHtml(x.m) : `<div class="ev"><span>${fmtDT(x.e.at)}</span> · ${esc(x.e.actor_name||'')} · ${evText(x.e)}</div>`).join('') : '<p class="note">Henüz mesaj yok.</p>'}</div>
      </section>
      ${hist.length ? `<section class="panel mt"><h2>Bu müşterinin destek geçmişi <span class="sub">(${hist.length} konu)</span></h2>
        <div class="tablewrap"><table><tbody>${hist.map(h => `<tr data-hid="${h.id}"><td class="mono">${esc(tCode(h))}</td><td>${esc(h.subject)}<div class="sub">${h.product?esc(prodName(h.product)):'Ürün yok'} · açıldı ${fmtD(h.opened_at.slice(0,10))}</div></td><td>${supPill(h.status)}</td>${canSup()?`<td><button class="btn sm" data-merge="${h.id}" title="#${h.id} bu konunun içine taşınır">Buraya birleştir</button></td>`:''}</tr>`).join('')}</tbody></table></div>
        <p class="note">Aynı kurum veya aynı e-posta alan adından gelen diğer konular. Aynı ürün için olanları birleştirince tek bir support geçmişi oluşur.</p></section>` : ''}
      ${canSup() ? `<section class="panel mt"><h2>Not ekle</h2>
        <form id="nf" class="fs" novalidate>
          <div class="row r2"><label class="f">Tür<select name="src"><option value="note">Not</option><option value="gmail">E-posta</option><option value="call">Telefon görüşmesi</option><option value="meet">Meet / toplantı</option></select></label>
          <label class="f">Zaman<input type="datetime-local" name="at" value="${nowLocal()}"></label></div>
          <label class="f">Not <span class="hint">mail dışında konuşulanlar, yapılan iş, karar</span><textarea name="body" rows="4" required></textarea></label>
          <div class="row r2"><label class="f">Durumu da değiştir<select name="st"><option value="">Değiştirme</option>${opt(SUP_STATUS, '')}</select></label><div></div></div>
          <p><button class="btn primary">Notu kaydet</button></p>
        </form></section>
      <section class="panel mt"><h2>Konu numarasıyla birleştir</h2>
        <form id="mf" class="fs" novalidate><div class="row r2"><label class="f">Birleştirilecek konu no <span class="hint">virgülle birden fazla</span><input type="text" name="ids" placeholder="ör. 13, 33" inputmode="numeric"></label><div></div></div>
        <p class="note">Seçilen konuların mesajları ve geçmişi bu konuya (${esc(tCode(t))}) taşınır; eski konular silinir, özetleri buraya not olarak eklenir.</p><p><button class="btn">Birleştir</button></p></form></section>` : ''}
    </div>
    <aside>
      ${dealPanel(t, sugg)}
      ${rmaBox({ ticket_id:t.id }, (S.rmas||[]).filter(x => x.ticket_id === t.id))}
      <section class="panel mt"><h2>Takip</h2>
        <form id="tf" class="fs" novalidate><fieldset ${canSup()?'':'disabled'} style="border:0;padding:0;margin:0;min-width:0">
          <label class="f">Durum<select name="status">${opt(SUP_STATUS, t.status)}</select></label>
          <label class="f">Sorumlu<select name="assignee"><option value="">—</option>${supPeople.map(p=>`<option value="${p.id}" ${t.assignee===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
          <div class="f wbox"><span class="wt">İlgili kişiler</span><span class="hint">yeni müşteri mailinde onlara da bildirim gider</span>
            <div class="watchers">${supPeople.filter(p => p.id !== t.assignee).map(p=>`<label class="chk"><input type="checkbox" name="w" value="${p.id}" ${(t.watchers||[]).includes(p.id)?'checked':''}> ${esc(p.name)}</label>`).join('')}</div></div>
          <label class="f">Öncelik<select name="priority">${opt(SUP_PRIO, t.priority)}</select></label>
          <label class="f">Kategori<select name="category">${opt(SUP_CAT, t.category)}</select></label>
          <label class="f">Ürün<select name="product"><option value="">—</option>${S.products.map(p=>`<option value="${p.code}" ${t.product===p.code?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
          <label class="f">Müşteri (kişi)<input type="text" name="customer_name" value="${esc(t.customer_name||'')}"></label>
          <label class="f">Kurum / bayi<input type="text" name="organization" value="${esc(t.organization||'')}"></label>
          <label class="f">Ülke<input type="text" name="country" value="${esc(t.country||'')}"></label>
          <label class="f">E-posta<input type="email" name="contact_email" value="${esc(t.contact_email||'')}"></label>
          <label class="f">Etiketler <span class="hint">virgülle ayır</span><input type="text" name="tags" value="${esc((t.tags||[]).join(', '))}"></label>
          <label class="f">Özet<textarea name="summary" rows="4">${esc(t.summary||'')}</textarea></label>
          <label class="f">Çözüm <span class="hint">kapanınca ne yapıldı</span><textarea name="resolution" rows="3">${esc(t.resolution||'')}</textarea></label>
          ${canSup()?'<p><button class="btn primary">Kaydet</button></p>':'<p class="note">Düzenlemek için yöneticiden <b>Support</b> rolü iste.</p>'}
        </fieldset></form>
        <dl class="kv mt">
          <dt>Son müşteri</dt><dd>${fmtDT(t.last_inbound_at)}</dd>
          <dt>Son Acrome</dt><dd>${fmtDT(t.last_outbound_at)}</dd>
          ${t.closed_at?`<dt>Kapandı</dt><dd>${fmtDT(t.closed_at)}</dd>`:''}
          ${(t.gmail_thread_ids||[]).length?`<dt>Gmail</dt><dd><a href="${esc(gmailFind(t.subject))}" target="_blank" rel="noopener" title="Kendi Gmail kutunda bu konunun maillerini arar">Gmail'imde ara ↗</a> <span class="sub">${t.gmail_thread_ids.length} yazışma</span></dd>`:''}
          ${(t.basecamp_urls||[]).length?`<dt>Basecamp</dt><dd>${t.basecamp_urls.map(u=>`<a href="${esc(safeUrl(u))}" target="_blank" rel="noopener">bağlantı ↗</a>`).join('<br>')}</dd>`:''}
        </dl>
      </section>
    </aside>
  </div>`);

  qa('.msg .more').forEach(b => b.onclick = () => { b.previousElementSibling.classList.remove('clip'); b.remove(); });
  const upd = async (fields, msg) => {
    const { error } = await sb.from('support_tickets').update(fields).eq('id', id);
    if (error) return toast(dbErr(error), true);
    toast(msg || 'Kaydedildi'); await loadSupport(); viewTicket(id);
  };
  const cl = q('#tclose'); if (cl) cl.onclick = () => {
    if (!q('#tf').resolution.value.trim()) { q('#tf').resolution.focus(); return toast('Kapatmadan önce "Çözüm" alanına ne yapıldığını yaz, sonra Kapat\'a tekrar bas.', true); }
    upd({ status:'closed', resolution: q('#tf').resolution.value.trim() }, 'Konu kapatıldı');
  };
  const ro = q('#treopen'); if (ro) ro.onclick = () => upd({ status:'ours' }, 'Konu yeniden açıldı');
  const dl = q('#tdel'); if (dl) dl.onclick = async () => {
    if (!confirmInline(dl, 'Silmek için tekrar bas')) return;
    const { error } = await sb.from('support_tickets').delete().eq('id', id);
    if (error) return toast(dbErr(error), true);
    S.tickets = S.tickets.filter(x => x.id !== id); toast('Konu silindi'); location.hash = '#/support';
  };
  const doMerge = async (ids, btn) => {
    const { error } = await sb.rpc('support_merge', { keep:id, drops:ids });
    if (error) { if (btn) btn.disabled = false; return toast(dbErr(error), true); }
    toast(`#${ids.join(', #')} bu konuya birleştirildi`); await loadSupport(); viewTicket(id);
  };
  qa('[data-merge]').forEach(b => b.onclick = e => { e.stopPropagation(); if (!confirmInline(b, `#${b.dataset.merge} bu konuya taşınacak, onaylamak için tekrar bas`)) return; b.disabled = true; doMerge([+b.dataset.merge], b); });
  qa('tr[data-hid]').forEach(r => r.onclick = () => location.hash = '#/support/' + r.dataset.hid);
  const mf = q('#mf'); if (mf) mf.onsubmit = e => { e.preventDefault(); const ids = [...new Set(e.target.ids.value.split(/[^0-9]+/).filter(Boolean).map(Number))].filter(x => x !== id); if (!ids.length) return toast('Konu numarası gir', true); const b = e.target.querySelector('button'); if (!confirmInline(b, 'Onaylamak için tekrar bas')) return; b.disabled = true; doMerge(ids, b); };
  q('#aicopy') && (q('#aicopy').onclick = () => { navigator.clipboard.writeText(t.ai_reply || '').then(() => toast('Taslak kopyalandı'), () => toast('Kopyalanamadı', true)); });
  if (!canSup()) return;
  const link = async (dealId, src) => {
    const { error } = await sb.from('support_tickets').update({ deal_id: dealId, deal_link_source: dealId ? src : null }).eq('id', id);
    if (error) return toast(dbErr(error), true);
    toast(dealId ? 'Sipariş bağlandı' : 'Sipariş bağlantısı kaldırıldı'); await loadSupport(); viewTicket(id);
  };
  qa('[data-link]').forEach(b => b.onclick = () => link(+b.dataset.link, 'manual'));
  q('#dunlink') && (q('#dunlink').onclick = () => link(null));
  q('#dform') && (q('#dform').onsubmit = e => { e.preventDefault(); const v = e.target.no.value.trim().toUpperCase().replace(/^(ACRPO)?[- ]?/, 'ACRPO-'); const d = S.deals.find(x => (x.order_no || '').toUpperCase() === v); if (!d) return toast('Bu numarada sipariş bulunamadı', true); link(d.id, 'manual'); });
  q('#tf').onsubmit = e => {
    e.preventDefault(); const f = e.target;
    const v = n => f[n].value.trim() || null;
    const assignee = v('assignee');
    const watchers = [...f.querySelectorAll('input[name=w]:checked')].map(x => x.value).filter(x => x !== assignee);
    upd({ status:f.status.value, assignee, watchers, priority:f.priority.value, category:f.category.value, product:v('product'),
      customer_name:v('customer_name'), organization:v('organization'), country:v('country'), contact_email:v('contact_email'),
      tags: f.tags.value.split(',').map(x => x.trim()).filter(Boolean), summary:v('summary'), resolution:v('resolution') });
  };
  q('#nf').onsubmit = e => {
    e.preventDefault(); return busy(e, async () => { const f = e.target; const body = f.body.value.trim();
    if (!body) return toast('Not boş olamaz', true);
    const at = f.at.value ? new Date(f.at.value).toISOString() : new Date().toISOString();
    const { error } = await sb.from('support_messages').insert({ ticket_id:id, source:f.src.value, direction:'internal', sent_at:at, body,
      from_name: S.profile.full_name || S.profile.email, from_email: S.profile.email });
    if (error) return toast(dbErr(error), true);
    if (f.st.value && f.st.value !== t.status) return upd({ status:f.st.value }, 'Not eklendi');
    toast('Not eklendi'); await loadSupport(); await viewTicket(id);
  }); };
  qa('[data-delm]').forEach(b => b.onclick = async () => {
    if (!confirmInline(b, 'Silmek için tekrar bas')) return;
    const { error } = await sb.from('support_messages').delete().eq('id', +b.dataset.delm);
    if (error) return toast(dbErr(error), true);
    toast('Not silindi'); viewTicket(id);
  });
}

function aiPanel(t, n){
  if (!t.ai_summary) return `<section class="panel ai"><h2>Yapay zekâ özeti</h2><p class="note" style="margin:0">Bu konunun özeti henüz hazırlanmadı. Her gün 09:30 ve 16:30'daki senkronda, yeni mail gelen konularla birlikte sırayla hazırlanır.</p></section>`;
  const stale = t.ai_msg_count != null && n > t.ai_msg_count;
  return `<section class="panel ai"><h2>Yapay zekâ özeti</h2><p class="note" style="margin:-6px 0 10px">${fmtDT(t.ai_updated_at)} itibarıyla tüm geçmişten${stale?' · <span class="amber-txt">sonra yeni mesaj geldi, bir sonraki senkronda güncellenecek</span>':''}</p>
    <p style="margin:0;white-space:pre-wrap">${esc(t.ai_summary)}</p>
    ${t.ai_next_step ? `<h3 class="mt">Önerilen adım</h3><p style="margin:0;white-space:pre-wrap">${esc(t.ai_next_step)}</p>` : ''}
    ${t.ai_reply ? `<h3 class="mt">Önerilen dönüş <button class="btn sm" id="aicopy" style="margin-left:8px">Kopyala</button></h3><div class="draft">${esc(t.ai_reply)}</div><p class="note" style="margin:6px 0 0">Taslaktır; göndermeden önce kontrol edin. Mail sistemden gönderilmez.</p>` : ''}
  </section>`;
}
function dealPanel(t, sugg){
  const d = t.deal_id ? S.deals.find(x => x.id === t.deal_id) : null;
  const items = d => Object.entries(d.items||{}).map(([c,q])=>`${fmtN(q)}× ${esc(prodName(c))}`).join(', ');
  const src = { order_no:'sipariş numarasından', auto:'müşteri + ürün eşleşmesinden', manual:'elle' };
  if (d) return `<section class="panel"><h2>Sipariş</h2><dl class="kv">
      <dt>Sipariş</dt><dd><a href="#/kayit/${d.id}" class="mono">${esc(d.order_no || d.opp_no)}</a></dd>
      <dt>Müşteri</dt><dd>${esc(custName(d))}${d.reseller?` <span class="sub">(${esc(d.reseller)})</span>`:''}</dd>
      ${items(d)?`<dt>Ürünler</dt><dd>${items(d)}</dd>`:''}
      <dt>Sipariş / sevk</dt><dd>${fmtD(d.order_date)} / ${fmtShip(d)}</dd></dl>
      <p class="note">Eşleşme: ${src[t.deal_link_source] || '—'}${canSup()?` · <button class="linkbtn" id="dunlink">kaldır</button>`:''}</p></section>`;
  const opts = sugg.map(s => { const x = S.deals.find(y => y.id === s.deal_id); return x ? `<li><div class="sg-t"><a href="#/kayit/${x.id}" class="mono">${esc(x.order_no)}</a> ${esc(custName(x))}<div class="sub">${fmtD(x.order_date)} · ${esc(s.reason||'')}</div></div>${canSup()?`<button class="btn sm" data-link="${x.id}">Bağla</button>`:''}</li>` : ''; }).join('');
  return `<section class="panel"><h2>Sipariş</h2>
    ${opts ? `<p class="note" style="margin-top:0">Hangi sipariş olduğu kesin değil. Olası siparişler:</p><ul class="sugg">${opts}</ul>` : '<p class="note" style="margin-top:0">Bu konu bir siparişle eşleşmedi.</p>'}
    <div class="banner" style="margin:8px 0 0">Emin değilseniz müşteriye <b>sipariş numarasını</b> (ACRPO-…) veya cihazın <b>seri numarasını</b> sorun.</div>
    ${canSup() ? `<form id="dform" class="fs" novalidate style="margin-top:10px"><label class="f">Sipariş no ile bağla<input name="no" type="text" placeholder="ACRPO-512" list="dealnos"></label><datalist id="dealnos">${S.deals.filter(x=>x.order_no).slice(-400).map(x=>`<option value="${esc(x.order_no)}">${esc(custName(x))}</option>`).join('')}</datalist><p style="margin:6px 0 0"><button class="btn sm">Bağla</button></p></form>` : ''}
  </section>`;
}

// ---------------------------------------------------------------- BİLDİRİMLER
const PUSH_FN = APP_CONFIG.supabaseUrl + '/functions/v1/support-push';
const b64ToU8 = b => { const p = '='.repeat((4 - b.length % 4) % 4); const r = atob((b + p).replace(/-/g,'+').replace(/_/g,'/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
async function enablePush(btn){
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return toast('Bu tarayıcı bildirim desteklemiyor. iPhone\'da önce Acrome ERP yazılımını Paylaş → Ana Ekrana Ekle ile ekleyip oradan açın.', true);
  btn.disabled = true;
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    if (await Notification.requestPermission() !== 'granted') throw new Error('Bildirim izni verilmedi');
    const tok = (await sb.auth.getSession()).data.session?.access_token;
    const { publicKey } = await (await fetch(PUSH_FN + '?action=publicKey', { headers:{ apikey: APP_CONFIG.supabaseKey, Authorization: 'Bearer ' + tok } })).json();
    if (!publicKey) throw new Error('Bildirim servisine ulaşılamadı');
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey: b64ToU8(publicKey) });
    const j = sub.toJSON();
    const { error } = await sb.from('push_subscriptions').upsert({ endpoint:j.endpoint, p256dh:j.keys.p256dh, auth:j.keys.auth, user_agent:navigator.userAgent.slice(0,200) }, { onConflict:'endpoint' });
    if (error) throw error;
    toast('Bu cihazda bildirimler açıldı'); viewNotifications();
  } catch(e) { btn.disabled = false; toast(e.message || String(e), true); }
}
const NOTIF_KIND = { sayim:'Stok sayımı', sayim_rapor:'Stok sayımı', masraf:'Masraf', asama:'Üretim aşaması', alim:'Alım', mesai:'Geç kalma', ncr:'Uygunsuzluk', siparis:'Sipariş', rma:'RMA' };
const notifText = n => { if (n.ticket_id) { const t = (S.tickets || []).find(x => x.id === n.ticket_id); return `Yeni support maili · <span class="mono">${t ? esc(tCode(t)) : '#' + n.ticket_id}</span> ${esc(t ? t.subject : '')}`; }
  return n.title ? `${NOTIF_KIND[n.kind] ? `<b>${NOTIF_KIND[n.kind]}</b> · ` : ''}${esc(n.title)}` : 'Test bildirimi'; };
async function viewNotifications(){
  shell('bildirimler', `<div class="empty">Yükleniyor…</div>`);
  const [nr, sr] = await Promise.all([
    sb.from('support_notifications').select('*').order('created_at', { ascending:false }).limit(100),
    sb.from('push_subscriptions').select('id,user_agent,created_at').order('created_at'),
  ]);
  const ns = nr.data || [], subs = sr.data || [];
  const tk = id => (S.tickets||[]).find(t => t.id === id);
  let here = false; try { const reg = await navigator.serviceWorker?.getRegistration('sw.js'); here = !!(reg && await reg.pushManager.getSubscription()); } catch {}
  shell('bildirimler', `<div class="pagehead"><div><h1>Bildirimler</h1><p class="lede">Bir support konusuna müşteriden yeni mail geldiğinde konunun sorumlusuna ve ilgili kişilerine telefon/bilgisayar bildirimi gider. Stok sayımı bildirimleri (Depo / Stok rolü) burada görünür ve kayıtlı e-posta adresine gönderilir.</p></div></div>
    <section class="panel"><h2>Bu cihaz</h2>
      <p class="note" style="margin-top:0">${here ? 'Bu cihazda bildirimler açık.' : 'Bu cihazda bildirim almak için aç. Telefon ve bilgisayarda ayrı ayrı açılır.'} Kayıtlı cihaz sayın: ${subs.length}.</p>
      <p style="display:flex;gap:8px;flex-wrap:wrap">${here ? '' : '<button class="btn primary" id="pon">Bu cihazda bildirimleri aç</button>'}<button class="btn" id="ptest">Test bildirimi gönder</button>${ns.some(n=>!n.read_at)?'<button class="btn" id="pread">Hepsini okundu say</button>':''}${ns.some(n=>n.read_at)?'<button class="btn" id="pdelr">Okunanları sil</button>':''}${ns.length?'<button class="btn danger" id="pdelall">Tümünü sil</button>':''}</p>
    </section>
    <div class="tablewrap mt">${ns.length ? `<table><tbody>${ns.map(n => { const t = tk(n.ticket_id); return `<tr data-nt="${n.ticket_id||''}" data-nl="${esc(n.link||'')}" data-nid2="${n.id}" class="${n.read_at?'':'unread'}"><td style="white-space:nowrap">${fmtDT(n.created_at)}</td><td>${n.ticket_id ? `Yeni support maili · <span class="mono">#${n.ticket_id}</span> ${esc(t ? t.subject : '')}` : n.title ? `${/^sayim/.test(n.kind || '') ? '<b>Stok sayımı</b> · ' : n.kind === 'masraf' ? '<b>Masraf</b> · ' : n.kind === 'asama' ? '<b>Üretim aşaması</b> · ' : n.kind === 'alim' ? '<b>Alım</b> · ' : ''}${esc(n.title)}` : 'Test bildirimi'}</td><td>${n.read_at ? '<span class="sub">okundu</span>' : '<b>yeni</b>'}</td><td style="width:1%"><button class="btn ndel" data-nid="${n.id}" title="Bildirimi sil" aria-label="Bildirimi sil">Sil</button></td></tr>`; }).join('')}</tbody></table>` : '<div class="empty">Henüz bildirim yok.</div>'}</div>`);
  q('#pon') && (q('#pon').onclick = e => enablePush(e.target));
  q('#ptest').onclick = async e => { e.target.disabled = true; const { data, error } = await sb.rpc('support_push_test'); e.target.disabled = false; if (error) return toast(dbErr(error), true); toast('Test gönderildi'); await loadSupport(); viewNotifications(); };
  q('#pread') && (q('#pread').onclick = async () => { await sb.from('support_notifications').update({ read_at: new Date().toISOString() }).is('read_at', null); await loadSupport(); viewNotifications(); });
  const ndel = async (qb, msg) => { const { error } = await qb; if (error) return toast(dbErr(error), true); toast(msg); await loadSupport(); viewNotifications(); };
  q('#pdelr') && (q('#pdelr').onclick = () => ndel(sb.from('support_notifications').delete().not('read_at', 'is', null), 'Okunan bildirimler silindi'));
  q('#pdelall') && (q('#pdelall').onclick = e => { if (e.target.dataset.ok) return ndel(sb.from('support_notifications').delete().gte('id', 0), 'Tüm bildirimler silindi'); e.target.dataset.ok = 1; e.target.textContent = 'Emin misin? Tekrar bas'; });
  qa('.ndel').forEach(b => b.onclick = e => { e.stopPropagation(); ndel(sb.from('support_notifications').delete().eq('id', +b.dataset.nid), 'Bildirim silindi'); });
  qa('tr[data-nt]').forEach(r => r.onclick = async () => { if (r.dataset.nt) return location.hash = '#/support/' + r.dataset.nt;
    if (r.dataset.nl) { await sb.from('support_notifications').update({ read_at: new Date().toISOString() }).eq('id', +r.dataset.nid2).is('read_at', null); loadSupport(); location.hash = r.dataset.nl; } });
}

// Yeni konu sayfası İngilizce (kullanıcı kararı 21.11): konu, kişi adı ve ilk not müşteriye giden kayıt e-postasına girer; sayfa bunu işaretler ve önizler
const SUP_CAT_EN = { support:'Technical support', sales:'Sales', admin:'Administrative / payment', other:'Other' };
async function viewTicketNew(){
  if (!S.supSet) await loadSupport();
  await people();
  // label.f dikey flex: ad + rozet tek satırda kalsın diye tek span içinde; Subject zorunluluğu JS'te denetlenir (otomatik Türkçe "Zorunlu alan" notu çıkmasın)
  const lb = (t, c) => `<span>${t}${c ? ' <span class="pill" style="background:var(--amber-soft);color:var(--amber);font-weight:600" title="This text is sent to the customer">sent to customer</span>' : ''}</span>`;
  shell('support-yeni', `<p><a href="#/support">← Support list</a></p><h1>New support ticket</h1>
  <p class="lede">Record a request that came by phone, Meet, Basecamp, in person or by e-mail to another address. Mails sent to support@acrome.net are added automatically. Every ticket gets a permanent code (SUP-00000).</p>
  <p class="banner" id="tnwarn"><b>Write in English.</b> If "Send confirmation e-mail" is ticked, the <b>subject</b>, the <b>customer's first name</b> and the <b>request / first note</b> are e-mailed to the customer exactly as typed (from support@acrome.net). Do not put internal notes, prices or colleague names in these fields.</p>
  <form id="tn" class="fs" style="max-width:760px" novalidate>
    <label class="f">${lb('Subject (required)', 1)}<input type="text" name="subject"></label>
    <div class="row r2"><label class="f">Category<select name="category">${Object.entries(SUP_CAT_EN).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
    <label class="f">Product<select name="product"><option value="">—</option>${S.products.map(p=>`<option value="${p.code}">${esc(p.name)}</option>`).join('')}</select></label></div>
    <div class="row r2"><label class="f">${lb('Customer name', 1)}<input type="text" name="customer_name" placeholder="First name is used in the greeting"></label><label class="f">Organization / reseller<input type="text" name="organization"></label></div>
    <div class="row r2"><label class="f">Country<input type="text" name="country"></label><label class="f">Customer e-mail<input type="email" name="contact_email"></label></div>
    <div class="row r2"><label class="f">Assignee<select name="assignee"><option value="">—</option>${supPeople.map(p=>`<option value="${p.id}" ${p.id===((S.supSet||{}).default_assignee||S.profile.id)?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
    <label class="f">Source<select name="src"><option value="note">Note</option><option value="gmail">E-mail</option><option value="call">Phone</option><option value="meet">Meet</option></select></label></div>
    <label class="f">${lb('Request / first note', 1)}<textarea name="body" rows="5"></textarea></label>
    <label class="chk"><input type="checkbox" name="ack" checked> Send confirmation e-mail to the customer (ticket code, subject and request; replies go to support@acrome.net)</label>
    <details class="mt" id="tnpv" open><summary>Customer e-mail preview</summary><pre class="sub" id="tnpvb" style="white-space:pre-wrap;font-family:inherit;margin:8px 0 0;padding:10px;border:1px solid var(--line);border-radius:var(--radius)"></pre></details>
    <p><button class="btn primary">Open ticket</button></p>
  </form>`);
  const f = q('#tn'), v = n => f[n].value.trim() || null;
  const pv = () => { const on = f.ack.checked; q('#tnpv').hidden = !on; q('#tnwarn').hidden = !on; if (!on) return;
    const first = (v('customer_name') || '').split(/\s+/)[0] || 'Customer';
    q('#tnpvb').textContent = `To: ${v('contact_email') || '(customer e-mail missing — no e-mail will be sent)'}
Subject: [SUP-…] ${v('subject') || ''}

Dear ${first},

Thank you for contacting Acrome. We have opened a support ticket for your request.

Ticket number: SUP-…
Subject: ${v('subject') || ''}
${v('body') ? `
Your request:
${v('body')}
` : ''}
Our team will get back to you as soon as possible. Please keep the ticket number in the subject line when you reply to this e-mail.

Best regards,
Acrome Support
support@acrome.net`; };
  f.addEventListener('input', pv); f.ack.onchange = pv; pv();
  f.onsubmit = e => {
    e.preventDefault(); return busy(e, async () => {
    if (!v('subject')) return toast('Subject is required', true);
    if (f.ack.checked && !v('contact_email')) return toast('Enter the customer e-mail or untick "Send confirmation e-mail"', true);
    const { data, error } = await sb.from('support_tickets').insert({ subject:v('subject'), category:f.category.value, product:v('product'), customer_name:v('customer_name'),
      organization:v('organization'), country:v('country'), contact_email:v('contact_email'), assignee:v('assignee'), status:'ours' }).select('id').single();
    if (error) return toast(dbErr(error), true);
    if (v('body')) await sb.from('support_messages').insert({ ticket_id:data.id, source:f.src.value, direction:'internal', body:v('body'), from_name:S.profile.full_name || S.profile.email, from_email:S.profile.email });
    let msg = 'Ticket opened', bad = false;
    if (f.ack.checked && v('contact_email')) { const r = await sb.rpc('support_ticket_ack', { p_ticket:data.id }); bad = !!r.error; msg = r.error ? 'Ticket opened; confirmation e-mail failed: ' + dbErr(r.error) : `Ticket ${r.data} opened; confirmation e-mail is on its way (within 5 min)`; }
    await loadSupport(); toast(msg, bad); location.hash = '#/support/' + data.id;
  }); };
}

// ================================================================ RMA
function rmaBox(link, list, cls){
  if (!list.length && !canRma()) return '';
  return `<section class="panel ${cls||'mt'}"><h2>RMA</h2>${list.length ? `<ul class="sugg">${list.map(r => `<li><a href="#/rma/${r.id}" class="mono">${esc(r.code)}</a> ${rmaPill(r.status)} <span class="sub">${fmtD(r.requested_at)}</span></li>`).join('')}</ul>` : '<p class="note" style="margin-top:0">Bu kayda bağlı RMA yok.</p>'}
    ${canRma() ? `<p style="margin:8px 0 0"><a class="btn sm" href="#/rma-yeni/${link.ticket_id ? 't' + link.ticket_id : 'd' + link.deal_id}">RMA aç</a></p>` : ''}</section>`;
}
const RMA_ST = { requested:'Talep', approved:'Onaylandı', in_transit:'Ürün yolda', received:'Teslim alındı', diagnosis:'Teşhis', quote:'Teklif / onay bekleniyor', repair:'Tamirde', test:'Test', shipped_back:'Geri gönderildi', closed:'Kapandı', cancelled:'İptal' };
const RMA_FLOW = ['requested','approved','in_transit','received','diagnosis','quote','repair','test','shipped_back','closed'];
const RMA_OUT = { repaired:'Tamir edildi', replaced:'Değiştirildi', refunded:'İade edildi', not_repairable:'Tamir edilemedi', no_fault:'Arıza bulunamadı' };
const RMA_COST = { customs_duty:'Gümrük vergisi', vat:'KDV', broker:'Gümrük müşaviri', freight_in:'Navlun (geliş)', freight_out:'Navlun (gidiş)', courier:'Kurye / kargo', insurance:'Sigorta', parts:'Parça', labor:'İşçilik', other:'Diğer' };
const RMA_REGIME = { returned_goods:'Geri gelen eşya', inward_processing:'Dahilde işleme', outward_processing:'Hariçte işleme', temporary:'Geçici ithalat / ihracat', none:'Gümrük yok (yurt içi)', other:'Diğer' };
const CURR = ['TRY','USD','EUR','GBP'];
const rmaPill = st => `<span class="pill rp-${['closed','cancelled'].includes(st)?'done':['received','diagnosis','quote','repair','test'].includes(st)?'in':'out'}">${RMA_ST[st]||st}</span>`;
const rmaOpen = r => !r.is_draft && !['closed','cancelled'].includes(r.status);
const rmaAtUs = r => ['received','diagnosis','quote','repair','test'].includes(r.status);
const rmaLate = r => rmaOpen(r) && r.estimated_ready_at && r.estimated_ready_at < today() && !r.shipped_back_at;
const dDiff = (a, b) => a && b ? Math.round((new Date(b) - new Date(a)) / 864e5) : null;
const fmtTRY = n => n ? (+n).toLocaleString('tr-TR', { maximumFractionDigits:0 }) + ' ₺' : '—';
const canRma = () => can('support','admin');
const rmaState = { tab:'open', q:'' };

async function loadRma(){
  const [{ data, error }, w] = await Promise.all([sb.from('v_rma').select('*').order('requested_at', { ascending:false }).order('id', { ascending:false }),
    sb.from('rma').select('id').eq('root_cause_waived', true)]);
  S.rmas = error ? [] : data; S.rmaErr = error ? error.message : null;
  S.rmaWaived = new Set(w.error ? [] : (w.data || []).map(x => x.id)); // kök nedensiz ilerletilenler (SQL öncesi boş)
}
const rmaNoCause = r => (S.rmaWaived || new Set()).has(r.id) && !String(r.root_cause || '').trim() ? ' <span class="pill" style="background:var(--amber-soft);color:var(--amber)">kök neden yok</span>' : '';
// ürün bazlı geçmiş ortalama tamir süresi (geliş → tamir bitişi), tahmini süre önerisi için
function avgRepairDays(product){
  const xs = (S.rmas||[]).filter(r => r.product === product && r.received_at && r.repaired_at).map(r => dDiff(r.received_at, r.repaired_at));
  return xs.length ? Math.round(xs.reduce((a,b) => a+b, 0) / xs.length) : null;
}

async function viewRma(){
  if (yOn('rma')) return yRma();
  await loadRma();
  const R = S.rmas, s = rmaState;
  const tabs = { open:'Açık', atus:'Ürün bizde', late:'Gecikenler', closed:'Kapanan', draft:'Taslaklar', all:'Tümü' };
  const mon = today().slice(0,7);
  const closedM = R.filter(r => r.status === 'closed' && (r.delivered_at||'').slice(0,7) === mon);
  const tat = R.filter(r => r.received_at && r.shipped_back_at).map(r => dDiff(r.received_at, r.shipped_back_at));
  const draw = () => {
    const ql = s.q.trim().toLocaleLowerCase('tr');
    const rows = R.filter(r => (s.tab === 'all' || (s.tab === 'draft' ? r.is_draft : s.tab === 'open' ? rmaOpen(r) && !r.is_draft : s.tab === 'atus' ? rmaAtUs(r) : s.tab === 'late' ? rmaLate(r) : !rmaOpen(r)))
      && (!ql || [r.code, r.customer, r.serial_no, r.fault_reported, r.diagnosis, r.failed_component, r.root_cause, prodName(r.product), r.order_no, r.invoice_in_no, r.invoice_out_no, r.import_decl_no, r.export_decl_no].join(' ').toLocaleLowerCase('tr').includes(ql)));
    q('#rtbl').innerHTML = rows.length ? `<table><thead><tr><th class="nosort">RMA</th><th class="nosort">Müşteri</th><th class="nosort">Ürün / seri no</th><th class="nosort">Durum</th><th class="nosort">Garanti</th><th class="nosort">Ürün geliş</th><th class="nosort">Tahmini hazır</th><th class="nosort num">Maliyet</th></tr></thead><tbody>
      ${rows.map(r => `<tr data-rid="${r.id}"><td class="mono" style="white-space:nowrap">${esc(r.code)}${r.is_draft?' <span class="pill rp-draft">Taslak</span>':''}${rmaNoCause(r)}<div class="sub">${fmtD(r.requested_at)}</div></td>
        <td>${esc(r.customer || '—')}${r.ticket_id?`<div class="sub">Support #${r.ticket_id}</div>`:''}</td>
        <td>${r.product?esc(prodName(r.product)):'—'}${r.serial_no?`<div class="sub">${unitLink(r.serial_no)}</div>`:''}</td>
        <td>${rmaPill(r.status)}${r.outcome?`<div class="sub">${RMA_OUT[r.outcome]}</div>`:''}${r.failed_component?`<div class="sub">${esc(r.failed_component)}</div>`:''}</td>
        <td>${r.in_warranty == null ? '<span class="sub">—</span>' : r.in_warranty ? '<span class="ok-txt">Garanti içi</span>' : '<span class="amber-txt">Garanti dışı</span>'}${r.warranty_end?`<div class="sub">${fmtD(r.warranty_end)}'e kadar</div>`:''}</td>
        <td>${fmtD(r.received_at)}</td>
        <td class="${rmaLate(r)?'late-txt':''}">${fmtD(r.estimated_ready_at)}${rmaLate(r)?`<div class="sub late-txt">${dDiff(r.estimated_ready_at, today())} gün gecikti</div>`:''}</td>
        <td class="num">${fmtTRY(r.cost_try)}${r.missing_fx?'<div class="sub amber-txt">kur eksik</div>':''}</td></tr>`).join('')}
      <tr class="tfoot"><td colspan="8">${rows.length} RMA</td></tr></tbody></table>`
      : `<div class="empty">${R.length ? 'Bu filtrede RMA yok.' : 'Henüz RMA kaydı yok. Support konusundan, sipariş sayfasından veya “Yeni RMA” ile açabilirsiniz.'}</div>`;
    rowNav('#rtbl tr[data-rid]', 'rid', 'rma');
  };
  shell('rma', `<div class="pagehead"><div><h1>RMA</h1><p class="lede">Tamir / iade kayıtları: tarihler, garanti, faturalar, gümrük ve tüm masraflar. Kod: sipariş no + RMA sırası (ör. ACRPO-512-RMA#1).</p></div>
    <div style="display:flex;gap:8px"><a class="btn" href="#/rma-rapor">3 aylık rapor</a>${canRma()?'<a class="btn primary" href="#/rma-yeni">Yeni RMA</a>':''}</div></div>
    ${S.rmaErr ? `<div class="banner">RMA verisi okunamadı: ${esc(S.rmaErr)}</div>` : ''}
    <div class="kpis">
      <div class="kpi"><div class="v">${R.filter(rmaOpen).length}</div><div class="l">Açık RMA</div><div class="d">${R.filter(r => rmaOpen(r) && r.in_warranty).length} garanti içi</div></div>
      <div class="kpi"><div class="v">${R.filter(rmaAtUs).length}</div><div class="l">Ürün bizde</div><div class="d">Teslim alındı → test</div></div>
      <div class="kpi ${R.filter(rmaLate).length?'alert':''}"><div class="v">${R.filter(rmaLate).length}</div><div class="l">Tahmini süreyi aşan</div><div class="d">Hâlâ gönderilmedi</div></div>
      <div class="kpi"><div class="v">${tat.length ? Math.round(tat.reduce((a,b)=>a+b,0)/tat.length) : '—'}</div><div class="l">Ort. dönüş (gün)</div><div class="d">Geliş → geri gönderim</div></div>
      <div class="kpi"><div class="v">${closedM.length}</div><div class="l">Bu ay kapanan</div><div class="d">Toplam maliyet ${fmtTRY(R.reduce((a,r)=>a+(+r.cost_try||0),0))}</div></div>
    </div>
    <div class="toolbar"><div class="seg">${Object.entries(tabs).map(([k,v])=>`<button data-rt="${k}" class="${k===s.tab?'on':''}">${v}</button>`).join('')}</div>
      <input type="search" id="rq" placeholder="Ara: RMA, müşteri, seri no, fatura, beyanname…" value="${esc(s.q)}" aria-label="RMA ara" style="max-width:360px"></div>
    <div class="tablewrap" id="rtbl"></div>`);
  qa('[data-rt]').forEach(b => b.onclick = () => { s.tab = b.dataset.rt; viewRma(); });
  q('#rq').oninput = e => { s.q = e.target.value; draw(); };
  draw();
}

// 3 aylık RMA raporu (çeyrek: talep tarihine göre)
const quarterOf = d => `${d.slice(0,4)}-Ç${Math.floor((+d.slice(5,7) - 1) / 3) + 1}`;
// ---------------------------------------------------------------- SUPPORT RAPORU
// Aylık gelen / kapanan konu, kapanma ve ilk cevap süreleri, ürün ve sorumlu kırılımı, açık konuların yaşı
const srState = { per:'12', cat:'support' };
const medianOf = a => { const v = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
// ---------------------------------------------------------------- WEB SOHBETLERİ
// acrome.com/support yardım sayfasındaki müşteri sohbetleri. Veriler ayrı Supabase projesinde (acrome-customer-support);
// bu sayfa oradaki `chat` fonksiyonuna kendi ERP oturum anahtarıyla (x-erp-jwt) bağlanır. Sunucu, kişinin ERP'de
// Support veya Yönetici rolü olduğunu ERP'ye sorarak doğrular.
const WC_STATUS = { waiting:'Bekliyor', human:'Canlı', bot:'Asistan', closed:'Kapandı' };
const WC_CLS = { waiting:'sp-ours', human:'sp-new', bot:'sp-customer', closed:'sp-closed' };
const WC_PRODUCTS = { STEWART_PRO:'Stewart Pro Platform', STEWART:'Stewart Platform', BB:'Ball and Beam', BBT:'Ball Balancing Table', COPTER1D:'1-DoF Copter', COPTER3D:'2/3-DoF Copter', ACROBOT:'Acrobot', DELTA:'Delta Robot', ARM4:'4-Axis Robot', PEND:'Linear Inverted Pendulum', MRK:'Mobile Robotics Kit', SMD:'SMD RED', OTHER:'Diğer / bilinmiyor' };
// sunucunun sabit devir nedenleri (asistanın kendi yazdığı nedenler olduğu gibi gösterilir)
const WC_REASON = { "assistant not available for the customer's region":'Asistan bu ülke için kapalı (ücretsiz Gemini AB/AEA, İngiltere ve İsviçre için kullanılamaz)',
  'assistant not configured (no API key)':'Asistan kapalı (API anahtarı yok)', 'assistant reply limit reached':'Asistan cevap sınırına ulaştı',
  'assistant busy (free quota used up)':'Asistan meşgul (ücretsiz kota doldu)', 'assistant error':'Asistan hata verdi', 'customer asked for a person':'Müşteri bir mühendisle görüşmek istedi',
  'installation session request':'Kurulum randevusu talebi' };
const wcReason = r => WC_REASON[r] || r || '';
// müşterinin eklediği fotoğraflar (özel depoda; bağlantı 24 saat geçerli, sayfa yenilenince yenisi gelir)
const wcPhotos = m => (m.attachments || []).filter(a => a.url).length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">${(m.attachments || []).filter(a => a.url).map(a =>
  `<a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener" title="Tam boyut aç"><img src="${esc(safeUrl(a.url))}" alt="Müşteri fotoğrafı" loading="lazy" style="display:block;max-width:260px;max-height:260px;border-radius:6px;border:1px solid var(--line)"></a>`).join('')}</div>` : '';
const wcPill = st => `<span class="pill ${WC_CLS[st] || ''}">${WC_STATUS[st] || esc(st)}</span>`;
const WC = { convs:null, waiting:0, tab:'waiting', timer:null, err:null };
const canWc = () => can('support','admin') && !!(window.APP_CONFIG && APP_CONFIG.helpChatUrl);
const wcAgo = ts => { if (!ts) return '—'; const m = Math.floor((Date.now() - new Date(ts)) / 6e4);
  return m < 1 ? 'şimdi' : m < 60 ? m + ' dk önce' : m < 1440 ? Math.floor(m / 60) + ' sa önce' : ago(ts); };
async function wcCall(action, body = {}){
  const { data:{ session } } = await sb.auth.getSession();
  const r = await fetch(APP_CONFIG.helpChatUrl, { method:'POST',
    headers:{ 'Content-Type':'application/json', apikey:APP_CONFIG.helpChatKey, Authorization:'Bearer ' + APP_CONFIG.helpChatKey, 'x-erp-jwt':session?.access_token || '' },
    body:JSON.stringify({ action, ...body }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Web sohbet servisi yanıt vermedi (' + r.status + ')');
  return j;
}
// Okunmamış: bu cihazda sohbeti en son açtığınızdan beri müşteri yeni mesaj yazdı (customer_msgs sayacı arttı)
const WC_SEEN_KEY = 'wc_seen';
const wcSeen = () => { try { return JSON.parse(localStorage.getItem(WC_SEEN_KEY) || '{}'); } catch { return {}; } };
function wcMarkSeen(c){ const s = wcSeen(); if (s[c.id] === (c.customer_msgs || 0)) return; s[c.id] = c.customer_msgs || 0;
  if (WC.convs) { const ids = new Set(WC.convs.map(x => x.id)); Object.keys(s).forEach(k => { if (!ids.has(k)) delete s[k]; }); }
  try { localStorage.setItem(WC_SEEN_KEY, JSON.stringify(s)); } catch {} wcBadge(); }
const wcUnread = (c, seen = wcSeen()) => !c.archived_at && (c.status === 'waiting' || c.status === 'human') && (c.customer_msgs || 0) > (seen[c.id] ?? 0);
// ilgilenilmesi gerekenler: mühendis bekleyenler + okunmamış mesajı olan canlı sohbetler (menü sayacı ve sekme başlığı)
const wcAttention = () => { const seen = wcSeen(); return (WC.convs || []).filter(c => !c.archived_at && (c.status === 'waiting' || wcUnread(c, seen))).length; };
let wcTitle = null;
function wcBadge(){
  WC.waiting = wcAttention();
  const el = document.querySelector('.nav a[href="#/web-sohbet"] .count');
  if (el) { el.textContent = WC.waiting || ''; el.classList.toggle('hot', !!WC.waiting); }
  if (wcTitle === null) wcTitle = document.title.replace(/^\(\d+\) /, '');
  document.title = (WC.waiting ? `(${WC.waiting}) ` : '') + wcTitle;
}
// kısa "ding" (tarayıcı, sayfaya en az bir kez tıklanmadan ses çalmaya izin vermeyebilir)
function wcDing(){ try { const a = new (window.AudioContext || window.webkitAudioContext)(), t = a.currentTime;
  [[880, 0], [1320, 0.12]].forEach(([f, d]) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; o.connect(g); g.connect(a.destination);
    g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.2, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.25); o.start(t + d); o.stop(t + d + 0.3); });
  setTimeout(() => a.close(), 800); } catch {} }
// masaüstü bildirimi (izin Web sohbetleri sayfasındaki düğmeyle verilir); tıklayınca sohbet açılır
function wcDesktop(c, text){
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try { const n = new Notification(text, { body:[c.customer_name || 'Müşteri', WC_PRODUCTS[c.product] || '', c.access_code || ''].filter(Boolean).join(' · '),
      tag:'wc-' + c.id + '-' + (c.customer_msgs || 0) + '-' + c.status, icon:'app-icon-192.png' });   // aynı olay birden çok sekmede tek bildirim
    n.onclick = () => { window.focus(); location.hash = '#/web-sohbet/' + c.id; n.close(); }; } catch {}
}
// iki yükleme arasında ne değişti: yeni bekleyen sohbet veya bekleyen/canlı sohbete yeni müşteri mesajı
function wcEvents(prev, convs){
  if (!prev) return [];
  const ev = [];
  convs.forEach(c => { if (c.archived_at || location.hash === '#/web-sohbet/' + c.id) return; const p = prev.get(c.id);
    if (c.status === 'waiting' && (!p || p.status !== 'waiting')) ev.push([c, c.kind === 'installation' ? 'Yeni kurulum randevusu talebi' : 'Bir müşteri mühendis bekliyor']);
    else if ((c.status === 'waiting' || c.status === 'human') && p && (c.customer_msgs || 0) > p.msgs) ev.push([c, 'Web sohbetinde yeni müşteri mesajı']); });
  return ev;
}
async function wcLoad(){
  try { const j = await wcCall('erp_list'); WC.convs = j.convs || []; WC.err = null; }
  catch (e) { WC.err = e.message; WC.convs = WC.convs || []; }
  if (!WC.err) {
    // bu cihazda ilk kez: mevcut sohbetler okunmuş sayılır, yalnız bundan sonra gelenler "yeni" olur
    if (localStorage.getItem(WC_SEEN_KEY) === null) try { localStorage.setItem(WC_SEEN_KEY, JSON.stringify(Object.fromEntries(WC.convs.map(c => [c.id, c.customer_msgs || 0])))); } catch {}
    const ev = wcEvents(WC.prev, WC.convs);
    WC.prev = new Map(WC.convs.map(c => [c.id, { status:c.status, msgs:c.customer_msgs || 0 }]));
    if (ev.length) { wcDing(); ev.slice(0, 3).forEach(([c, t]) => wcDesktop(c, t));
      toast(ev.length === 1 ? `${ev[0][1]}: ${ev[0][0].customer_name || 'müşteri'}` : `Web sohbetlerinde ${ev.length} yeni gelişme`); }
  }
  wcBadge();
}
// sayfadan çıkınca yenileme durur
function wcPoll(hashRe, fn, ms){ clearTimeout(WC.timer); WC.timer = setTimeout(async () => { if (!hashRe.test(location.hash)) return; try { await fn(); } catch {} wcPoll(hashRe, fn, ms); }, ms); }
// arka planda 20 saniyede bir: menü sayacı, sekme başlığı ve bildirimler (ERP'nin herhangi bir sayfası açıkken)
let wcBg = null;
function wcBackground(){ if (wcBg || !canWc()) return; wcLoad(); wcBg = setInterval(wcLoad, 20e3); }

async function viewWebChats(){
  shell('web-sohbet', `<div class="empty">Yükleniyor…</div>`);
  await wcLoad();
  const tabs = { waiting:'Bekleyen', human:'Canlı', bot:'Asistanda', closed:'Kapanan', archived:'Arşiv', all:'Tümü' };
  // arşivlenen sohbetler yalnız Arşiv sekmesinde; diğer sekmeler (Tümü dahil) onları göstermez
  const inTab = (c, k) => k === 'archived' ? !!c.archived_at : !c.archived_at && (k === 'all' || c.status === k);
  const draw = () => {
    const C = WC.convs || [];
    const n = k => C.filter(c => inTab(c, k)).length;
    const rows = C.filter(c => inTab(c, WC.tab)), seen = wcSeen();
    q('#wcseg').innerHTML = Object.entries(tabs).map(([k, v]) => `<button data-wt="${k}" class="${k === WC.tab ? 'on' : ''}">${v} <span class="sub">${n(k)}</span></button>`).join('');
    qa('#wcseg button').forEach(b => b.onclick = () => { WC.tab = b.dataset.wt; draw(); });
    q('#wctbl').innerHTML = rows.length ? `<table><thead><tr><th class="nosort">Müşteri</th><th class="nosort">Sipariş</th><th class="nosort">Ürün</th><th class="nosort">Ülke</th><th class="nosort">Durum</th><th class="nosort">Devir nedeni</th><th class="nosort">Son mesaj</th><th class="nosort"></th></tr></thead><tbody>
      ${rows.map(c => `<tr data-wid="${esc(c.id)}"><td><b style="font-weight:600">${esc(c.customer_name || 'İsimsiz ziyaretçi')}</b>${c.kind === 'installation' ? ' <span class="pill sp-high">Kurulum</span>' : ''}${wcUnread(c, seen) ? ' <span class="pill sp-ours">yeni mesaj</span>' : ''}<div class="sub">${esc([c.organization, c.customer_email].filter(Boolean).join(' · '))}</div></td>
        <td class="mono">${esc(c.access_code || '—')}</td><td>${esc(WC_PRODUCTS[c.product] || c.product || '—')}</td><td>${esc(c.country ? ctryName(c.country) : '—')}</td>
        <td>${wcPill(c.status)}${c.assigned_to ? `<div class="sub">${esc(c.assigned_to)}</div>` : ''}${c.case_saved ? '<div class="sub">vaka kaydedildi</div>' : ''}</td>
        <td><div class="sub clamp">${esc(wcReason(c.handoff_reason))}</div></td><td style="white-space:nowrap">${wcAgo(c.last_message_at)}</td>
        <td style="white-space:nowrap">${c.archived_at ? `<button class="btn sm" data-wa="unarchive" data-id="${esc(c.id)}">Arşivden çıkar</button>`
          : `${c.status !== 'closed' ? `<button class="btn sm" data-wa="closed" data-id="${esc(c.id)}">Kapat</button> ` : ''}<button class="btn sm" data-wa="archive" data-id="${esc(c.id)}">Arşivle</button>`}</td></tr>`).join('')}
      <tr class="tfoot"><td colspan="8">${rows.length} sohbet</td></tr></tbody></table>`
      : `<div class="empty">${WC.tab === 'waiting' ? 'Bekleyen müşteri yok.' : 'Bu sekmede sohbet yok.'}</div>`;
    rowNav('#wctbl tr[data-wid]', 'wid', 'web-sohbet');
    qa('#wctbl [data-wa]').forEach(b => b.onclick = async e => { e.stopPropagation(); b.disabled = true;
      try { await wcCall('erp_status', { id:b.dataset.id, status:b.dataset.wa });
        toast(b.dataset.wa === 'archive' ? 'Sohbet arşivlendi (müşteri yeniden yazarsa geri gelir)' : b.dataset.wa === 'closed' ? 'Sohbet kapatıldı' : 'Sohbet arşivden çıkarıldı');
        await wcLoad(); draw(); } catch (er) { toast(er.message, true); b.disabled = false; } });
    const nClosed = n('closed');
    q('#wcbulk').innerHTML = WC.tab === 'closed' && nClosed ? `<button class="btn" id="wcarch">Kapananların hepsini arşivle (${nClosed})</button>` : '';
    if (q('#wcarch')) q('#wcarch').onclick = async () => { if (!confirm(nClosed + ' kapanmış sohbet arşivlensin mi? Arşiv sekmesinde durmaya devam ederler.')) return;
      try { const r = await wcCall('erp_archive_closed'); toast(r.archived + ' sohbet arşivlendi'); await wcLoad(); draw(); } catch (er) { toast(er.message, true); } };
    q('#wcerr').innerHTML = WC.err ? `<div class="banner">Web sohbetleri okunamadı: ${esc(WC.err)}</div>` : '';
    const np = 'Notification' in window ? Notification.permission : 'none';
    q('#wcnotif').innerHTML = np === 'default' ? '<button class="btn" id="wcnon">Masaüstü bildirimlerini aç</button>'
      : np === 'denied' ? '<span class="sub" title="Tarayıcının adres çubuğundaki kilit simgesinden bu site için bildirimlere izin verin">Masaüstü bildirimleri tarayıcıda engelli</span>'
      : np === 'granted' ? '<span class="sub">Masaüstü bildirimleri açık</span>' : '';
    if (q('#wcnon')) q('#wcnon').onclick = async () => { const r = await Notification.requestPermission();
      if (r === 'granted') { toast('Masaüstü bildirimleri açıldı'); wcDing(); new Notification('Acrome ERP', { body:'Web sohbetlerinde yeni mesaj olunca böyle haber vereceğiz.', icon:'app-icon-192.png' }); } draw(); };
  };
  shell('web-sohbet', `<div class="pagehead"><div><h1>Web sohbetleri</h1><p class="lede">acrome.com/support yardım sayfasındaki müşteri sohbetleri. Asistan önce kılavuzlardan cevap verir; bilemediğinde veya müşteri isteyince sohbet <b>Bekleyen</b> sekmesine düşer. Liste 10 saniyede bir yenilenir. ERP'nin herhangi bir sayfası açıkken yeni bekleyen sohbet veya müşteri mesajı gelince ses, bildirim ve menüde sayaç çıkar.</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span id="wcnotif"></span><a class="btn" href="#/web-sohbet-kodlar">Sipariş numaraları</a></div></div>
    <div id="wcerr"></div><div class="toolbar"><div class="seg" id="wcseg"></div><span id="wcbulk"></span></div><div id="wctbl"></div>`);
  draw();
  wcPoll(/^#\/web-sohbet\/?$/, async () => { await wcLoad(); draw(); }, 10e3);
}

async function viewWebChat(id){
  shell('web-sohbet', `<div class="empty">Yükleniyor…</div>`);
  let d;
  try { d = await wcCall('erp_get', { id }); }
  catch (e) { return shell('web-sohbet', `<h1>Sohbet açılamadı</h1><p>${esc(e.message)}</p><p><a href="#/web-sohbet">← Web sohbetleri</a></p>`); }
  let c = d.conv, last = 0;
  const msgHtml = m => {
    if (m.role === 'system') return `<div class="ev" data-mid="${m.id}">${esc(m.content)} · ${wcAgo(m.created_at)}</div>`;
    const who = m.role === 'customer' ? (c.customer_name || 'Müşteri') : m.role === 'bot' ? 'Asistan' : (m.author || 'Acrome');
    const cls = m.role === 'customer' ? 'msg-in' : m.role === 'agent' ? 'msg-out' : 'msg-internal';
    const src = (m.sources || []).length ? `<div class="sub" style="margin-top:6px">${m.sources.map(s => `<a href="${esc(safeUrl(s.url))}${s.page ? '#page=' + s.page : ''}" target="_blank" rel="noopener">[${s.n}] ${esc(s.title)}${s.page ? ', s.' + s.page : ''}</a>`).join(' · ')}</div>` : '';
    return `<div class="msg ${cls}" data-mid="${m.id}"><header><span class="who">${esc(who)}</span><span class="when">${new Date(m.created_at).toLocaleString('tr-TR', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' })}</span></header>${m.content ? `<div class="body">${esc(m.content)}</div>` : ''}${wcPhotos(m)}${src}</div>`;
  };
  const addMsgs = list => { const box = q('#wcmsgs'); if (!box) return; let added = false;
    (list || []).forEach(m => { if (m.id <= last) return; last = m.id; box.insertAdjacentHTML('beforeend', msgHtml(m)); added = true; });
    if (added) box.lastElementChild?.scrollIntoView({ block:'nearest' }); };
  const head = () => {
    q('#wchead').innerHTML = `<div class="pagehead"><div><h1>${esc(c.customer_name || 'İsimsiz ziyaretçi')} ${wcPill(c.status)}${c.archived_at ? ' <span class="pill">arşivde</span>' : ''}${c.case_saved ? ' <span class="pill sp-closed">vaka kaydedildi</span>' : ''}</h1>
      <p class="lede">${[c.organization && esc(c.organization), c.customer_email && `<a href="mailto:${esc(c.customer_email)}">${esc(c.customer_email)}</a>`, c.access_code && `sipariş <span class="mono">${esc(c.access_code)}</span>`, esc(WC_PRODUCTS[c.product] || c.product || ''), c.country && esc(ctryName(c.country)), 'başladı ' + new Date(c.created_at).toLocaleString('tr-TR', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' }), c.assigned_to && 'sorumlu: ' + esc(c.assigned_to)].filter(Boolean).join(' · ')}</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${c.status !== 'human' ? '<button class="btn primary" data-ws="human">Devral</button>' : ''}
        ${c.status !== 'bot' ? '<button class="btn" data-ws="bot">Asistana geri ver</button>' : ''}
        ${c.status !== 'closed' ? '<button class="btn" data-ws="closed">Kapat</button>' : ''}
        ${c.archived_at ? '<button class="btn" data-ws="unarchive">Arşivden çıkar</button>' : '<button class="btn" data-ws="archive">Arşivle</button>'}
        <button class="btn" id="wccase">Çözülmüş vaka olarak kaydet</button>
        ${c.customer_email ? `<a class="btn" href="mailto:${encodeURIComponent(c.customer_email)}?subject=${encodeURIComponent('Acrome support: ' + (WC_PRODUCTS[c.product] || 'your question'))}">E-posta</a>` : ''}</div></div>
      ${c.handoff_reason ? `<div class="banner"><b>Devir nedeni:</b> ${esc(wcReason(c.handoff_reason))}</div>` : ''}`;
    qa('#wchead [data-ws]').forEach(b => b.onclick = async () => { b.disabled = true;
      try { await wcCall('erp_status', { id, status:b.dataset.ws }); await refresh();
        if (b.dataset.ws === 'archive') { toast('Sohbet arşivlendi'); location.hash = '#/web-sohbet'; return; }
        if (b.dataset.ws === 'closed' && !c.case_saved && confirm('Sohbet kapandı. Asistan bir dahakine kendisi çözebilsin diye çözülmüş vaka olarak kaydedilsin mi?')) openCase(); }
      catch (e) { toast(e.message, true); b.disabled = false; } });
    q('#wccase').onclick = openCase;
  };
  const refresh = async () => { const r = await wcCall('erp_get', { id }); const was = c.status + c.case_saved + c.assigned_to + c.archived_at; c = r.conv;
    if (was !== c.status + c.case_saved + c.assigned_to + c.archived_at) head(); addMsgs(r.messages); if (location.hash === '#/web-sohbet/' + id) wcMarkSeen(c); };
  const openCase = async () => {
    const dlg = q('#wcdlg'); q('#wcderr').textContent = ''; ['wct','wcs','wcc','wcf'].forEach(k => q('#' + k).value = '');
    q('#wcp').value = c.product && c.product !== 'OTHER' ? c.product : ''; q('#wcf').placeholder = 'Asistan sohbetten taslak hazırlıyor…'; q('#wcsave').disabled = true; dlg.showModal();
    try { const { draft } = await wcCall('erp_draft_case', { id });
      q('#wct').value = draft.title || ''; q('#wcs').value = draft.symptom || ''; q('#wcc').value = draft.cause || ''; q('#wcf').value = draft.fix || '';
      if (draft.product_code && WC_PRODUCTS[draft.product_code] && draft.product_code !== 'OTHER') q('#wcp').value = draft.product_code; }
    catch (e) { q('#wcderr').textContent = 'Otomatik taslak hazırlanamadı (' + e.message + '). Kendiniz yazın.'; }
    q('#wcf').placeholder = ''; q('#wcsave').disabled = false;
  };

  shell('web-sohbet', `<p><a href="#/web-sohbet">← Web sohbetleri</a></p><div id="wchead"></div>
    <div class="timeline" id="wcmsgs" style="margin:12px 0 16px"></div>
    <form id="wcform" class="panel"><textarea id="wctext" rows="3" placeholder="Müşteriye yazın… (Enter gönderir, Shift+Enter yeni satır)" aria-label="Cevap" style="width:100%"></textarea>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px"><span class="sub">Cevap yazınca sohbeti devralırsınız; müşteri sayfası açıksa birkaç saniyede görür. Sohbet 4 saniyede bir yenilenir.</span><button class="btn primary" type="submit">Gönder</button></div></form>
    <dialog id="wcdlg" style="max-width:640px;width:94vw;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);color:var(--ink)"><form method="dialog" id="wcdform">
      <h2 style="margin-top:0">Çözülmüş vaka olarak kaydet</h2><p class="sub">Taslağı kontrol edin, müşteriye özel bilgileri çıkarın. Kaydedince asistan bunu sonraki müşteriler için kullanır.</p>
      <label class="f">Ürün<select id="wcp"><option value="">Tüm ürünler</option>${Object.entries(WC_PRODUCTS).filter(([k]) => k !== 'OTHER').map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
      <label class="f">Başlık<input id="wct" maxlength="200"></label>
      <label class="f">Belirti (müşterinin gördüğü)<textarea id="wcs" rows="2"></textarea></label>
      <label class="f">Sebep<textarea id="wcc" rows="2"></textarea></label>
      <label class="f">Çözüm<textarea id="wcf" rows="6"></textarea></label>
      <p class="err" id="wcderr" style="color:var(--red)"></p>
      <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" type="button" id="wccancel">Vazgeç</button><button class="btn primary" type="button" id="wcsave">Kaydet</button></div></form></dialog>`);
  head(); addMsgs(d.messages); wcMarkSeen(c);
  q('#wccancel').onclick = () => q('#wcdlg').close();
  q('#wcsave').onclick = async () => {
    const row = { id, product_code:q('#wcp').value, title:q('#wct').value.trim(), symptom:q('#wcs').value.trim(), cause:q('#wcc').value.trim(), fix:q('#wcf').value.trim() };
    if (!row.title || !row.fix) return q('#wcderr').textContent = 'Başlık ve çözüm gerekli.';
    q('#wcsave').disabled = true;
    try { await wcCall('erp_save_case', row); q('#wcdlg').close(); toast('Vaka kaydedildi; asistan artık bunu kullanır'); await refresh(); }
    catch (e) { q('#wcderr').textContent = e.message; q('#wcsave').disabled = false; }
  };
  q('#wcform').onsubmit = async e => { e.preventDefault(); const t = q('#wctext').value.trim(); if (!t) return;
    const btn = q('#wcform button[type=submit]'); btn.disabled = true;
    try { await wcCall('erp_reply', { id, text:t }); q('#wctext').value = ''; await refresh(); } catch (er) { toast(er.message, true); } btn.disabled = false; q('#wctext').focus(); };
  q('#wctext').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); q('#wcform').requestSubmit(); } };
  wcPoll(new RegExp('^#/web-sohbet/' + id + '$'), refresh, 4e3);
}

async function viewWebChatCodes(){
  shell('web-sohbet', `<div class="empty">Yükleniyor…</div>`);
  let d; try { d = await wcCall('erp_codes'); } catch (e) { return shell('web-sohbet', `<div class="banner">${esc(e.message)}</div>`); }
  shell('web-sohbet', `<p><a href="#/web-sohbet">← Web sohbetleri</a></p><div class="pagehead"><div><h1>Yardım sayfası sipariş numaraları</h1>
    <p class="lede">Müşteriler yardım sayfasına sipariş numarası, ad ve e-postayla girer. ERP'de <b>Kazanıldı</b> olan her sipariş kendiliğinden geçerlidir ve biri o numarayla ilk girdiğinde buraya eklenir. <b>Kapat</b> o numarayla giren herkesi dışarıda bırakır.</p></div></div>
    ${d.codes.length ? `<table><thead><tr><th class="nosort">Sipariş</th><th class="nosort">Ürün</th><th class="nosort">Giriş yapanlar</th><th class="nosort">Son kullanım</th><th class="nosort">Durum</th><th class="nosort"></th></tr></thead><tbody>
    ${d.codes.map(k => { const ppl = d.people.filter(p => p.access_code === k.code);
      return `<tr><td class="mono">${esc(k.code)}<div class="sub">${esc(k.created_by === 'ERP' ? 'ERP' : k.note || '')}</div></td><td>${esc(WC_PRODUCTS[k.product_code] || '—')}</td>
        <td>${ppl.length ? ppl.map(p => `${esc(p.name)} <span class="sub">${esc(p.email)}${p.organization ? ' · ' + esc(p.organization) : ''}</span>`).join('<br>') : '<span class="sub">kimse</span>'}</td>
        <td>${k.last_used_at ? wcAgo(k.last_used_at) : '—'}</td><td>${k.active ? '<span class="pill sp-closed">Açık</span>' : '<span class="pill sp-ours">Kapalı</span>'}</td>
        <td><button class="btn sm" data-wcode="${esc(k.code)}" data-on="${k.active ? 1 : 0}">${k.active ? 'Kapat' : 'Aç'}</button></td></tr>`; }).join('')}</tbody></table>`
    : '<div class="empty">Henüz kimse giriş yapmadı.</div>'}`);
  qa('[data-wcode]').forEach(b => b.onclick = async () => { const on = b.dataset.on === '1';
    if (on && !confirm(b.dataset.wcode + ' kapatılsın mı? Bu numarayla giren herkes yardım sayfasına ve sohbete erişemez.')) return;
    try { await wcCall('erp_code_active', { code:b.dataset.wcode, active:!on }); viewWebChatCodes(); } catch (e) { toast(e.message, true); } });
}

const fmtDur = h => h == null ? '—' : h < 1 ? `${Math.max(1, Math.round(h * 60))} dk` : h < 48 ? `${Math.round(h)} sa` : `${Math.round(h / 24)} gün`;
async function viewSupportReport(){
  const st = srState, { data, error } = await sb.rpc('support_report_rows');
  if (error) return shell('support-rapor', `<h1>Support raporu</h1><div class="empty">${esc(dbErr(error))}</div>`);
  const all = (data || []).filter(r => st.cat === 'all' ? r.category !== 'other' : r.category === 'support');
  const now = new Date(), years = [...new Set(all.map(r => new Date(r.opened_at).getFullYear()))].sort((a, b) => b - a);
  // dönem: son 12 ay ya da bir yıl ya da tümü
  let from, to = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  if (st.per === '12') from = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  else if (st.per === 'all') from = new Date(Math.min(...all.map(r => +new Date(r.opened_at)), +now)); else { from = new Date(+st.per, 0, 1); to = new Date(+st.per + 1, 0, 1); }
  from = new Date(from.getFullYear(), from.getMonth(), 1);
  const inP = d => d && new Date(d) >= from && new Date(d) < to;
  const hrs = (a, b) => (new Date(b) - new Date(a)) / 36e5;
  const opened = all.filter(r => inP(r.opened_at)), closed = all.filter(r => inP(r.closed_at));
  const open = all.filter(r => r.status !== 'closed'), ours = open.filter(r => r.status === 'new' || r.status === 'ours'), cust = open.filter(r => r.status === 'customer');
  const closeH = closed.map(r => hrs(r.opened_at, r.closed_at)), frH = opened.filter(r => r.first_out).map(r => hrs(r.first_in || r.opened_at, r.first_out));
  const fr2 = frH.length ? Math.round(frH.filter(h => h <= 48).length / frH.length * 100) : null;
  const estN = closed.filter(r => r.closed_est).length;
  // aylar
  const months = []; for (let d = new Date(from); d < to && d <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push(new Date(d));
  const mRows = months.map(m => { const e = new Date(m.getFullYear(), m.getMonth() + 1, 1), inM = d => d && new Date(d) >= m && new Date(d) < e;
    const o = all.filter(r => inM(r.opened_at)), c = all.filter(r => inM(r.closed_at));
    const back = all.filter(r => new Date(r.opened_at) < e && (!r.closed_at || new Date(r.closed_at) >= e)).length;
    return { m, o:o.length, c:c.length, back, cMed:medianOf(c.map(r => hrs(r.opened_at, r.closed_at))), fMed:medianOf(o.filter(r => r.first_out).map(r => hrs(r.first_in || r.opened_at, r.first_out))), est:c.filter(r => r.closed_est).length }; });
  const mMax = Math.max(1, ...mRows.map(x => Math.max(x.o, x.c)));
  // ürün
  const prods = {}; all.forEach(r => { const k = r.product || '—'; const o = prods[k] = prods[k] || { k, o:0, c:0, open:0, h:[] };
    if (inP(r.opened_at)) o.o++; if (inP(r.closed_at)) { o.c++; o.h.push(hrs(r.opened_at, r.closed_at)); } if (r.status !== 'closed') o.open++; });
  const prodRows = Object.values(prods).filter(x => x.o || x.c || x.open).sort((a, b) => (b.o + b.open) - (a.o + a.open));
  // sorumlu
  const ppl = {}; all.forEach(r => { const k = r.assignee_name || 'Atanmamış'; const o = ppl[k] = ppl[k] || { k, ours:0, cust:0, c:0 };
    if (r.status === 'new' || r.status === 'ours') o.ours++; if (r.status === 'customer') o.cust++; if (inP(r.closed_at)) o.c++; });
  const pplRows = Object.values(ppl).filter(x => x.ours || x.cust || x.c).sort((a, b) => (b.ours + b.cust) - (a.ours + a.cust));
  // açık konuların yaşı
  const age = r => (now - new Date(r.opened_at)) / 864e5, B = [['0–7 gün', 0, 7], ['8–30 gün', 7, 30], ['31–90 gün', 30, 90], ['90+ gün', 90, 1e9]];
  const oldest = [...open].sort((a, b) => new Date(a.opened_at) - new Date(b.opened_at)).slice(0, 10);
  const perLabel = st.per === '12' ? 'son 12 ay' : st.per === 'all' ? 'tüm zamanlar' : st.per;
  const mLab = m => `${MONTHS[m.getMonth()]}${st.per === '12' || st.per === 'all' ? ' ' + String(m.getFullYear()).slice(2) : ''}`;
  shell('support-rapor', `<div class="pagehead"><div><h1>Support raporu</h1><p class="lede">Gelen ve kapanan konular, kapanma ve ilk cevap süreleri (${esc(perLabel)}). Süreler medyandır: konuların yarısı bundan kısa sürede kapanır.</p></div>
    <div style="display:flex;gap:8px"><a class="btn" href="#/support">Konular</a><button class="btn" id="srcsv">CSV indir</button></div></div>
  <div class="toolbar" style="flex-wrap:wrap"><label class="f" style="width:170px">Dönem<select id="srp"><option value="12" ${st.per === '12' ? 'selected' : ''}>Son 12 ay</option>${years.map(y => `<option ${st.per === String(y) ? 'selected' : ''}>${y}</option>`).join('')}<option value="all" ${st.per === 'all' ? 'selected' : ''}>Tüm zamanlar</option></select></label>
    <label class="f" style="width:220px">Konular<select id="src"><option value="support" ${st.cat === 'support' ? 'selected' : ''}>Teknik destek (support)</option><option value="all" ${st.cat === 'all' ? 'selected' : ''}>Tümü (spam / tanıtım hariç)</option></select></label></div>
  <div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">
    <div class="kpi"><div class="l">Gelen konu</div><div class="v">${opened.length}</div><div class="d">${esc(perLabel)}</div></div>
    <div class="kpi"><div class="l">Kapanan konu</div><div class="v">${closed.length}</div><div class="d">${esc(perLabel)}</div></div>
    <div class="kpi ${ours.length ? 'alert' : ''}"><div class="l">Şu an açık</div><div class="v">${open.length}</div><div class="d">${ours.length} bizde · ${cust.length} müşteride</div></div>
    <div class="kpi"><div class="l">Kapanma süresi</div><div class="v">${fmtDur(medianOf(closeH))}</div><div class="d">medyan · ${closed.length} konu</div></div>
    <div class="kpi"><div class="l">İlk cevap süresi</div><div class="v">${fmtDur(medianOf(frH))}</div><div class="d">medyan · ${frH.length} konuda ölçüldü</div></div>
    <div class="kpi"><div class="l">48 saatte ilk cevap</div><div class="v">${fr2 == null ? '—' : fr2 + '%'}</div><div class="d">ilk cevabı ölçülen konular</div></div></div>
  <section class="panel mt"><h2>Aylık gelen ve kapanan</h2>
    <div class="bars" style="height:180px;grid-template-columns:repeat(${mRows.length},minmax(0,1fr))" role="img" aria-label="Aylık gelen ve kapanan konu sayısı">${mRows.map(x => `<div class="m" title="${MONTHS_LONG[x.m.getMonth()]} ${x.m.getFullYear()}: ${x.o} gelen, ${x.c} kapanan, ay sonunda ${x.back} açık"><span style="font-size:11px;color:var(--muted)">${x.o || x.c ? `${x.o}/${x.c}` : ''}</span><div class="pair"><div class="b" style="height:${x.o / mMax * 100}%"></div><div class="b" style="height:${x.c / mMax * 100}%;background:var(--green)"></div></div><div class="lbl">${mLab(x.m)}</div></div>`).join('')}</div>
    <div class="legend" style="margin-top:6px"><span><i style="background:var(--data)"></i>Gelen</span><span><i style="background:var(--green)"></i>Kapanan</span></div>
    <div class="tablewrap mt"><table><thead><tr><th class="nosort">Ay</th><th class="nosort num">Gelen</th><th class="nosort num">Kapanan</th><th class="nosort num">Ay sonunda açık</th><th class="nosort num">Kapanma süresi</th><th class="nosort num">İlk cevap</th></tr></thead><tbody>
      ${[...mRows].reverse().map(x => `<tr style="cursor:default"><td>${MONTHS_LONG[x.m.getMonth()]} ${x.m.getFullYear()}</td><td class="num">${x.o || ''}</td><td class="num">${x.c || ''}${x.est ? ` <span class="sub" title="${x.est} konunun kapanış tarihi son mesajdan tahmin edildi">~</span>` : ''}</td><td class="num">${x.back}</td><td class="num">${x.c ? fmtDur(x.cMed) : ''}</td><td class="num">${x.fMed != null ? fmtDur(x.fMed) : ''}</td></tr>`).join('')}
    </tbody></table></div></section>
  <div class="grid2 mt">
    <section class="panel"><h2>Ürüne göre</h2>${prodRows.length ? `<div class="tablewrap"><table><thead><tr><th class="nosort">Ürün</th><th class="nosort num">Gelen</th><th class="nosort num">Kapanan</th><th class="nosort num">Açık</th><th class="nosort num">Kapanma</th></tr></thead><tbody>
      ${prodRows.map(x => `<tr style="cursor:default"><td>${x.k === '—' ? '<span class="sub">Ürün belirtilmemiş</span>' : esc(prodName(x.k))}</td><td class="num">${x.o || ''}</td><td class="num">${x.c || ''}</td><td class="num">${x.open || ''}</td><td class="num">${x.h.length ? fmtDur(medianOf(x.h)) : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Kayıt yok.</div>'}</section>
    <section class="panel"><h2>Sorumluya göre</h2>${pplRows.length ? `<div class="tablewrap"><table><thead><tr><th class="nosort">Sorumlu</th><th class="nosort num">Bizde</th><th class="nosort num">Müşteride</th><th class="nosort num">Kapattığı (${esc(perLabel)})</th></tr></thead><tbody>
      ${pplRows.map(x => `<tr style="cursor:default"><td>${esc(x.k)}</td><td class="num ${x.ours ? 'late-txt' : ''}">${x.ours || ''}</td><td class="num">${x.cust || ''}</td><td class="num">${x.c || ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Kayıt yok.</div>'}
      <h2 class="mt">Açık konuların yaşı</h2><div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr));margin:0">${B.map(([l, a, b]) => { const n = open.filter(r => age(r) > a && age(r) <= b).length; return `<div class="kpi ${b > 90 && n ? 'alert' : ''}"><div class="l">${l}</div><div class="v">${n}</div></div>`; }).join('')}</div>
      ${oldest.length ? `<p class="sub mt" style="margin-bottom:4px">En eski açık konular</p><ul class="plain">${oldest.map(r => `<li><a href="#/support/${r.id}">#${r.id} ${esc(r.subject || '')}</a> <span class="sub">${esc(r.org || '')} · ${Math.round(age(r))} gün · ${SUP_STATUS[r.status] || r.status}</span></li>`).join('')}</ul>` : ''}</section></div>
  <p class="note">Gelen = o ay açılan konu, kapanan = o ay kapatılan konu. İlk cevap: müşterinin ilk mailinden Acrome'un ilk cevabına kadar geçen süre; eski Basecamp konularında müşteri maili kayıtlı olmadığı için çoğunda ölçülemez. ${estN ? `${estN} eski konunun kapanış tarihi, toplu aktarımda gerçek tarih bulunmadığı için son mesaj tarihinden tahmin edildi (tabloda ~ işaretli).` : ''}</p>`);
  q('#srp').onchange = e => { st.per = e.target.value; viewSupportReport(); };
  q('#src').onchange = e => { st.cat = e.target.value; viewSupportReport(); };
  q('#srcsv').onclick = () => { const head = ['Konu no', 'Konu', 'Kategori', 'Durum', 'Ürün', 'Kurum', 'Sorumlu', 'Açılış', 'Kapanış', 'Kapanış tahmini', 'Kapanma (gün)', 'İlk müşteri maili', 'İlk Acrome cevabı', 'İlk cevap (saat)'];
    const d = x => x ? new Date(x).toLocaleString('tr-TR') : '';
    const lines = [head, ...all.map(r => [r.id, r.subject, r.category, SUP_STATUS[r.status] || r.status, r.product ? prodName(r.product) : '', r.org, r.assignee_name, d(r.opened_at), d(r.closed_at), r.closed_est ? 'evet' : '',
      r.closed_at ? (hrs(r.opened_at, r.closed_at) / 24).toFixed(1).replace('.', ',') : '', d(r.first_in), d(r.first_out), r.first_out ? hrs(r.first_in || r.opened_at, r.first_out).toFixed(1).replace('.', ',') : ''])]
      .map(x => x.map(c => `"${csvSafe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines], { type:'text/csv;charset=utf-8' })); a.download = `support-raporu-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); };
}

async function viewRmaReport(qsel){
  await loadRma();
  const { data: costs } = await sb.from('rma_costs').select('rma_id,kind,direction,amount_try,currency,fx_rate');
  const qs = [...new Set((S.rmas||[]).map(r => quarterOf(r.requested_at)))].sort().reverse();
  const cur = qsel && qs.includes(decodeURIComponent(qsel)) ? decodeURIComponent(qsel) : (qs[0] || quarterOf(today()));
  const R = (S.rmas||[]).filter(r => quarterOf(r.requested_at) === cur);
  const ids = new Set(R.map(r => r.id));
  const C = (costs||[]).filter(c => ids.has(c.rma_id) && c.direction === 'cost');
  const sum = a => a.reduce((x,y) => x + (+y||0), 0);
  const tat = R.filter(r => r.received_at && r.shipped_back_at).map(r => dDiff(r.received_at, r.shipped_back_at));
  const rep = R.filter(r => r.received_at && r.repaired_at).map(r => dDiff(r.received_at, r.repaired_at));
  const grp = (arr, key) => { const m = new Map(); arr.forEach(r => { const k = (key(r) || '').trim() || '— (girilmemiş)'; m.set(k, (m.get(k)||0) + 1); }); return [...m.entries()].sort((a,b) => b[1]-a[1]); };
  const byKind = Object.keys(RMA_COST).map(k => [RMA_COST[k], sum(C.filter(c => c.kind === k).map(c => c.amount_try))]).filter(x => x[1]);
  const tbl = (head, rows) => rows.length ? `<table><thead><tr>${head.map(h=>`<th class="nosort">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="note">Veri yok.</p>';
  shell('rma-rapor', `<p><a href="#/rma">← RMA listesi</a></p>
  <div class="pagehead"><div><h1>RMA raporu · ${cur}</h1><p class="lede">Talep tarihi bu çeyrekte olan RMA'lar${R.some(r=>r.is_draft)?' (geçmişten çıkarılan taslaklar dahil)':''}.</p></div>
    <div style="display:flex;gap:8px;align-items:center"><select id="rq" aria-label="Çeyrek">${(qs.length?qs:[cur]).map(x=>`<option ${x===cur?'selected':''}>${x}</option>`).join('')}</select><button class="btn" data-print="1" type="button">Yazdır / PDF</button></div></div>
  <div class="kpis">
    <div class="kpi"><div class="v">${R.length}</div><div class="l">RMA</div><div class="d">${R.filter(r=>r.status==='closed').length} kapandı · ${R.filter(rmaOpen).length} açık</div></div>
    <div class="kpi"><div class="v">${R.filter(r=>r.in_warranty).length}</div><div class="l">Garanti içi</div><div class="d">${R.filter(r=>r.in_warranty===false).length} garanti dışı</div></div>
    <div class="kpi"><div class="v">${rep.length?Math.round(sum(rep)/rep.length):'—'}</div><div class="l">Ort. tamir (gün)</div><div class="d">Geliş → tamir bitti</div></div>
    <div class="kpi"><div class="v">${tat.length?Math.round(sum(tat)/tat.length):'—'}</div><div class="l">Ort. dönüş (gün)</div><div class="d">Geliş → geri gönderim</div></div>
    <div class="kpi"><div class="v">${fmtTRY(sum(C.map(c=>c.amount_try)))}</div><div class="l">Toplam masraf</div><div class="d">${C.filter(c=>c.currency!=='TRY'&&!c.fx_rate).length?'Kuru eksik satırlar hariç':'Tüm satırlar dahil'}</div></div>
  </div>
  <div class="grid sup-grid">
    <div>
      <section class="panel"><h2>Sorunlu parçalar</h2><div class="tablewrap">${tbl(['Arızalı parça / bileşen','Adet'], grp(R, r=>r.failed_component).map(([k,n])=>[esc(k), n]))}</div></section>
      <section class="panel mt"><h2>Sorunu ne çıkardı</h2><div class="tablewrap">${tbl(['Kök neden','Adet'], grp(R, r=>r.root_cause).map(([k,n])=>[esc(k), n]))}</div></section>
      <section class="panel mt"><h2>Bu çeyreğin RMA'ları</h2><div class="tablewrap">${tbl(['RMA','Müşteri','Ürün','Durum','Arızalı parça','Kök neden','Masraf'], R.map(r=>[`<a href="#/rma/${r.id}" class="mono">${esc(r.code)}</a>${r.is_draft?' <span class="pill rp-draft">Taslak</span>':''}`, esc(r.customer||'—'), r.product?esc(prodName(r.product)):'—', RMA_ST[r.status], esc(r.failed_component||'—'), esc(r.root_cause||'—'), fmtTRY(r.cost_try)]))}</div></section>
    </div>
    <aside>
      <section class="panel"><h2>Ürüne göre</h2><div class="tablewrap">${tbl(['Ürün','RMA'], grp(R, r=>prodName(r.product)).map(([k,n])=>[esc(k), n]))}</div></section>
      <section class="panel mt"><h2>Masraf kalemleri</h2><div class="tablewrap">${tbl(['Kalem','Tutar'], byKind.map(([k,v])=>[k, fmtTRY(v)]))}</div></section>
      <section class="panel mt"><h2>Sonuç</h2><div class="tablewrap">${tbl(['Sonuç','Adet'], grp(R.filter(r=>r.outcome), r=>RMA_OUT[r.outcome]).map(([k,n])=>[k,n]))}</div></section>
    </aside>
  </div>`);
  q('#rq').onchange = e => location.hash = '#/rma-rapor/' + encodeURIComponent(e.target.value);
}

async function viewRmaForm(id, preset){
  if (!S.rmas) await loadRma();
  await people();
  let r;
  if (id) {
    const { data } = await sb.from('v_rma').select('*').eq('id', id).maybeSingle();
    if (!data) return shell('rma', `<h1>RMA bulunamadı</h1><p><a href="#/rma">RMA listesine dön</a></p>`);
    r = data;
  } else {
    r = { status:'requested', requested_at: today(), invoice_in_currency:'USD', invoice_out_currency:'USD', charged_currency:'USD', ...preset };
    if (r.ticket_id && !r.deal_id) { const t = (S.tickets||[]).find(x => x.id === r.ticket_id); if (t) Object.assign(r, { deal_id:t.deal_id || null, product:r.product || t.product, customer_name: t.organization || t.customer_name }); }
    if (r.deal_id) { const d = S.deals.find(x => x.id === r.deal_id); if (d) { r.customer_name = r.customer_name || custName(d); if (!r.product) r.product = Object.keys(d.items||{})[0] || null; } }
  }
  const [cr, er] = id ? await Promise.all([
    sb.from('rma_costs').select('*').eq('rma_id', id).order('doc_date', { ascending:true, nullsFirst:true }).order('id'),
    sb.from('rma_events').select('*').eq('rma_id', id).order('at', { ascending:false }),
  ]) : [{ data:[] }, { data:[] }];
  const costs = cr.data || [], evs = er.data || [];
  const d = r.deal_id ? S.deals.find(x => x.id === r.deal_id) : null;
  const avg = r.product ? avgRepairDays(r.product) : null;
  const ed = canRma(), ncrs = id ? await ncrLinked('rma', id) : [];
  const v = k => esc(r[k] ?? '');
  const sel = (name, o, val, blank) => `<select name="${name}">${blank!==undefined?`<option value="">${blank}</option>`:''}${Object.entries(o).map(([k,l])=>`<option value="${k}" ${val===k?'selected':''}>${l}</option>`).join('')}</select>`;
  const cur = (name, val) => `<select name="${name}">${CURR.map(c=>`<option ${c===(val||'USD')?'selected':''}>${c}</option>`).join('')}</select>`;
  const dt = (name, label, hint) => `<label class="f">${label}${hint?` <span class="hint">${hint}</span>`:''}<input type="date" name="${name}" value="${v(name)}"></label>`;
  const tx = (name, label, hint, type='text') => `<label class="f">${label}${hint?` <span class="hint">${hint}</span>`:''}<input type="${type}" name="${name}" value="${v(name)}" ${type==='number'?'step="any"':''}></label>`;
  const ta = (name, label, rows=3) => `<label class="f">${label}<textarea name="${name}" rows="${rows}">${v(name)}</textarea></label>`;
  const nextSt = RMA_FLOW[RMA_FLOW.indexOf(r.status) + 1];
  const warrantyTxt = r.in_warranty == null ? (d ? 'Sevk tarihi yok, hesaplanamadı' : 'Sipariş bağlı değil') : `${r.in_warranty ? 'Garanti içi' : 'Garanti dışı'} · bitiş ${fmtD(r.warranty_end)} (${(r.deal_country||'').toUpperCase()==='TR'?'yurt içi 2 yıl':'yurt dışı 1 yıl'})`;
  const totals = (() => { const c = costs.filter(x=>x.direction==='cost'), i = costs.filter(x=>x.direction==='income'); const sum = a => a.reduce((s,x)=>s+(+x.amount_try||0),0); return { c:sum(c), i:sum(i), miss:costs.filter(x=>x.currency!=='TRY'&&!x.fx_rate).length }; })();

  shell(id ? 'rma' : 'rma-yeni', `<p><a href="#/rma">← RMA listesi</a></p>
  <div class="pagehead"><div><h1>${id ? esc(r.code) : 'Yeni RMA'}</h1>
    <p class="lede">${esc(r.customer || r.customer_name || 'Müşteri belirtilmemiş')}${r.order_no?` · <a href="#/kayit/${r.deal_id}" class="mono">${esc(r.order_no)}</a>`:''}${r.ticket_id?` · <a href="#/support/${r.ticket_id}">Support #${r.ticket_id}</a>`:''}</p>${ncrChips(ncrs)}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${r.is_draft?'<span class="pill rp-draft">Taslak</span>':''}${id?rmaPill(r.status):''}${id && !r.is_draft ? ncrBtn('rma', id, 'btn') : ''}
      ${id && ed && r.is_draft ? '<button class="btn" id="rconfirm">Taslağı onayla</button>' : ''}
      ${id && ed && nextSt && r.status!=='cancelled' ? `<button class="btn primary" id="rnext">→ ${RMA_ST[nextSt]}</button>` : ''}
      ${id && (can('admin') || (ed && r.is_draft)) ? '<button class="btn danger" id="rdel">Sil</button>' : ''}</div></div>
  ${r.is_draft ? `<div class="banner">Bu kayıt geçmiş support konusundan otomatik çıkarılmış bir <b>taslak</b>. Bilgileri kontrol edip “Taslağı onayla” deyin; yanlışsa silin.</div>` : ''}
  ${id && rmaLate(r) ? `<div class="banner">Tahmini hazır olma tarihi (${fmtD(r.estimated_ready_at)}) geçti; ürün henüz geri gönderilmedi.</div>` : ''}
  <div class="grid sup-grid">
  <div>
  <form id="rf" class="fs plain" novalidate><fieldset ${ed?'':'disabled'} style="border:0;padding:0;margin:0;min-width:0">
    <section class="panel"><h2>Genel</h2>
      <div class="row r2"><label class="f">Durum${sel('status', RMA_ST, r.status)}</label><label class="f">Sorumlu<select name="assignee"><option value="">—</option>${supPeople.map(p=>`<option value="${p.id}" ${r.assignee===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label></div>
      <div class="row r2"><label class="f">Sipariş no <span class="hint">RMA kodu buna göre verilir</span><input name="order" list="rdeals" value="${esc(d ? d.order_no : '')}" placeholder="ACRPO-512"></label>
        <label class="f">Support konusu no<input name="ticket_id" type="number" value="${v('ticket_id')}" placeholder="ör. 13"></label></div>
      <datalist id="rdeals">${S.deals.filter(x=>x.order_no).slice(-500).map(x=>`<option value="${esc(x.order_no)}">${esc(custName(x))}</option>`).join('')}</datalist>
      <div class="row r2">${tx('customer_name','Müşteri')}<label class="f">Ürün<select name="product"><option value="">—</option>${S.products.map(p=>`<option value="${p.code}" ${r.product===p.code?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label></div>
      ${r.serial_no ? `<p class="small noprint">Cihaz geçmişi: ${unitLink(r.serial_no)}</p>` : ''}
      <div class="row r2">${tx('serial_no','Seri numarası')}<label class="f">Garanti <span class="hint">${esc(warrantyTxt)}</span><select name="warranty_override"><option value="">Otomatik (sevk tarihinden)</option><option value="true" ${r.warranty_override===true?'selected':''}>Garanti içi say</option><option value="false" ${r.warranty_override===false?'selected':''}>Garanti dışı say</option></select></label></div>
      ${ta('fault_reported','Müşterinin bildirdiği arıza')}
    </section>
    <section class="panel mt"><h2>Tarihler</h2>
      <div class="row r3">${dt('requested_at','Talep')}${dt('approved_at','Onay (RMA no verildi)')}${dt('customer_shipped_at','Müşteri gönderdi')}</div>
      <div class="row r3">${dt('received_at','Ürün geliş')}${dt('diagnosed_at','Teşhis')}<label class="f">Tahmini tamir süresi (gün) ${avg!=null?`<span class="hint">bu üründe ort. ${avg} gün</span>`:''}<input type="number" name="estimated_repair_days" min="0" value="${v('estimated_repair_days')}"></label></div>
      <div class="row r3"><label class="f">Tahmini hazır <span class="hint">geliş + süre</span><input type="date" value="${v('estimated_ready_at')}" disabled></label>${dt('repaired_at','Tamir bitti')}${dt('shipped_back_at','Geri gönderildi')}</div>
      <div class="row r3">${dt('delivered_at','Müşteriye teslim')}<div></div><div></div></div>
    </section>
    <section class="panel mt"><h2>Teşhis ve tamir</h2>
      ${ta('diagnosis','Bulunan arıza')}
      <div class="row r2 req">${tx('failed_component','Arızalı parça / bileşen','zorunlu · ör. pendulum kontrol kartı, SMD, motor')}${tx('root_cause','Sorunu ne çıkardı (kök neden)','zorunlu · ör. limit switch kablosu, aşırı akım, nakliye')}</div>
      <p class="note" style="margin:-4px 0 10px">Bu iki alan doldurulmadan "Test", "Geri gönderildi" ve "Kapandı" aşamalarına geçilemez; 3 aylık raporda sorunlu parçalar buradan çıkar.</p>
      ${tx('parts_replaced','Değişen / gönderilen parçalar')}
      <div class="row r2">${tx('labor_hours','İşçilik (saat)','','number')}<label class="f">Sonuç${sel('outcome', RMA_OUT, r.outcome||'', '—')}</label></div>${ta('repair_note','Tamir notu',2)}
    </section>
    <section class="panel mt"><h2>Kargo</h2>
      <div class="row r2">${tx('in_carrier','Geliş kargo firması')}${tx('in_tracking','Geliş takip no')}</div>
      <div class="row r2">${tx('out_carrier','Gidiş kargo firması')}${tx('out_tracking','Gidiş takip no')}</div>
    </section>
    <section class="panel mt"><h2>Faturalar <span class="sub">(elle girilir)</span></h2>
      <h3>Gelen fatura <span class="sub">(müşteri / bayi proforma veya ticari fatura)</span></h3>
      <div class="row r4">${tx('invoice_in_no','No')}${dt('invoice_in_date','Tarih')}${tx('invoice_in_amount','Tutar','','number')}<label class="f">Para birimi${cur('invoice_in_currency', r.invoice_in_currency)}</label></div>
      <h3 class="mt">Giden fatura <span class="sub">(Acrome'un kestiği; garanti içiyse bedelsiz)</span></h3>
      <div class="row r4">${tx('invoice_out_no','No')}${dt('invoice_out_date','Tarih')}${tx('invoice_out_amount','Tutar','','number')}<label class="f">Para birimi${cur('invoice_out_currency', r.invoice_out_currency)}</label></div>
      <div class="row r4">${tx('charged_to_customer','Müşteriye yansıtılan','','number')}<label class="f">Para birimi${cur('charged_currency', r.charged_currency)}</label><div></div><div></div></div>
    </section>
    <section class="panel mt"><h2>Gümrük</h2>
      <div class="row r2"><label class="f">Rejim${sel('customs_regime', RMA_REGIME, r.customs_regime||'', '—')}</label>${tx('original_export_decl','İlk ihracat beyannamesi no','geri gelen eşya muafiyeti için')}</div>
      <div class="row r4">${tx('import_decl_no','Giriş beyannamesi')}${dt('import_decl_date','Tarih')}${tx('export_decl_no','Çıkış beyannamesi')}${dt('export_decl_date','Tarih')}</div>
      <p class="note" style="margin:0">Geri gelen eşya: ihracattan sonra 3 yıl içinde ve aynı haliyle dönen ürün vergiden muaf olabilir; ihracatta alınan KDV iadesi için teminat gerekebilir. Uygulamayı gümrük müşavirinizle teyit edin.</p>
    </section>
    <section class="panel mt"><h2>Not</h2>${ta('notes','Genel not',2)}</section>
    ${ed ? `<p class="mt"><button class="btn primary">${id?'Kaydet':'RMA aç'}</button></p>` : '<p class="note">Düzenlemek için <b>Support</b> veya <b>Yönetici</b> rolü gerekir.</p>'}
  </fieldset></form>
  </div>
  <aside>
    ${id ? `<section class="panel"><h2>Masraflar</h2>
      <dl class="kv"><dt>Toplam masraf</dt><dd><b>${fmtTRY(totals.c)}</b></dd>${totals.i?`<dt>Gelir</dt><dd>${fmtTRY(totals.i)}</dd>`:''}</dl>
      ${totals.miss?`<p class="note amber-txt">${totals.miss} satırda kur girilmemiş; TL toplamına dahil değil.</p>`:''}
      ${costs.length?`<ul class="sugg">${costs.map(c=>`<li>${RMA_COST[c.kind]||c.kind}${c.direction==='income'?' <span class="sub">(gelir)</span>':''}: <b>${fmtN(c.amount)} ${esc(c.currency)}</b>${c.currency!=='TRY'?` <span class="sub">× ${c.fx_rate??'?'} = ${fmtTRY(c.amount_try)}</span>`:''}<div class="sub">${[c.doc_no, c.doc_date?fmtD(c.doc_date):'', c.note].filter(Boolean).map(esc).join(' · ')}${ed?` · <button class="linkbtn" data-delc="${c.id}">sil</button>`:''}</div></li>`).join('')}</ul>`:'<p class="note">Henüz masraf yok.</p>'}
      ${ed ? `<form id="cf" class="fs mt" novalidate>
        <div class="row r2"><label class="f">Tür${sel('kind', RMA_COST, 'customs_duty')}</label><label class="f">Yön<select name="direction"><option value="cost">Masraf</option><option value="income">Gelir</option></select></label></div>
        <div class="row r2"><label class="f">Tutar<input type="number" step="any" name="amount" required></label><label class="f">Para birimi${cur('currency','TRY')}</label></div>
        <div class="row r2"><label class="f">Kur <span class="hint">TRY dışı için, o günün</span><input type="number" step="any" name="fx_rate"></label><label class="f">Belge tarihi<input type="date" name="doc_date" value="${today()}"></label></div>
        <label class="f">Belge no <span class="hint">fatura / beyanname / dekont</span><input name="doc_no"></label>
        <label class="f">Not<input name="note"></label>
        <p style="margin:6px 0 0"><button class="btn">Masraf ekle</button></p></form>` : ''}
    </section>
    <section class="panel mt"><h2>Süreler</h2><dl class="kv">
      <dt>Talep → geliş</dt><dd>${dDiff(r.requested_at, r.received_at) ?? '—'} gün</dd>
      <dt>Geliş → tamir</dt><dd>${dDiff(r.received_at, r.repaired_at) ?? '—'} gün</dd>
      <dt>Geliş → gönderim</dt><dd>${dDiff(r.received_at, r.shipped_back_at) ?? '—'} gün</dd></dl></section>
    <section class="panel mt"><h2>Geçmiş</h2>${evs.length?`<div class="timeline">${evs.map(e=>`<div class="ev"><span>${fmtDT(e.at)}</span> · ${esc(e.actor_name||'')} · ${e.kind==='created'?'RMA açıldı':`Durum: ${RMA_ST[e.old_value]||e.old_value||'—'} → <b>${RMA_ST[e.new_value]||e.new_value}</b>`}</div>`).join('')}</div>`:'<p class="note">—</p>'}</section>` : `<section class="panel"><h2>Bilgi</h2><p class="note" style="margin:0">RMA açıldıktan sonra masraf satırları (gümrük, KDV, navlun, parça…) eklenebilir. Kod, sipariş numarasına göre otomatik verilir.</p></section>`}
  </aside></div>`);

  if (!ed) return;
  const collect = f => {
    const o = {}; const g = n => f[n] ? f[n].value.trim() : '';
    for (const k of ['customer_name','product','serial_no','fault_reported','failed_component','requested_at','approved_at','customer_shipped_at','received_at','diagnosed_at','repaired_at','shipped_back_at','delivered_at','diagnosis','root_cause','parts_replaced','outcome','repair_note','in_carrier','in_tracking','out_carrier','out_tracking','invoice_in_no','invoice_in_date','invoice_in_currency','invoice_out_no','invoice_out_date','invoice_out_currency','charged_currency','customs_regime','original_export_decl','import_decl_no','import_decl_date','export_decl_no','export_decl_date','notes','assignee','status']) o[k] = g(k) || null;
    for (const k of ['labor_hours','invoice_in_amount','invoice_out_amount','charged_to_customer','estimated_repair_days','ticket_id']) o[k] = g(k) === '' ? null : +g(k);
    o.warranty_override = g('warranty_override') === '' ? null : g('warranty_override') === 'true';
    if (!o.requested_at) o.requested_at = today();
    const on = g('order').toUpperCase();
    if (on) { const dd = S.deals.find(x => (x.order_no||'').toUpperCase() === on || (x.order_no||'').toUpperCase() === 'ACRPO-' + on.replace(/^ACRPO[- ]?/,'')); if (!dd) throw new Error('Bu numarada sipariş bulunamadı: ' + on); o.deal_id = dd.id; } else o.deal_id = null;
    return o;
  };
  q('#rf').onsubmit = e => {
    e.preventDefault(); return busy(e, async () => { let o; try { o = collect(e.target); } catch (err) { return toast(err.message, true); }
    const res = id ? await sb.from('rma').update(o).eq('id', id).select('id').single() : await sb.from('rma').insert(o).select('id').single();
    if (res.error) return toast(dbErr(res.error), true);
    toast(id ? 'Kaydedildi' : 'RMA açıldı'); await loadRma(); location.hash = '#/rma/' + res.data.id; if (id) viewRmaForm(id);
  }); };
  q('#rnext') && (q('#rnext').onclick = async e => {
    const go = async o => { const { error } = await sb.from('rma').update({ status:nextSt, ...o }).eq('id', id); if (error) return toast(dbErr(error), true); toast(RMA_ST[nextSt]); await loadRma(); viewRmaForm(id); };
    // tamir sonrası aşamalar (test, geri gönderildi, kapandı) kök neden ister; boşsa sorulur, istenirse "kök nedensiz" ilerletilir
    if (['test', 'shipped_back', 'closed'].includes(nextSt) && !String(r.root_cause || '').trim()) {
      if (q('#rcbox')) return; const closing = nextSt === 'closed', b = e.currentTarget;
      b.insertAdjacentHTML('afterend', `<span id="rcbox" class="tpbox"><label class="f" style="display:inline-flex;gap:6px;align-items:center">Sorunu ne çıkardı? <input id="rcin" maxlength="500" style="min-width:240px"></label>
        <button class="btn primary" id="rcsave" type="button">Kaydet ve ${closing ? 'kapat' : 'ilerle'}</button><button class="btn" id="rcwaive" type="button">Kök nedensiz ${closing ? 'kapat' : 'ilerle'}</button>${ncrBtn('rma', id, 'btn')}</span>`);
      q('#rcin').focus();
      q('#rcsave').onclick = () => { const v = q('#rcin').value.trim(); if (!v) { q('#rcin').focus(); return toast('Kök nedeni yazın ya da "kök nedensiz" devam edin', true); } go({ root_cause:v }); };
      q('#rcwaive').onclick = () => go({ root_cause_waived:true }); return; }
    go({}); });
  q('#rconfirm') && (q('#rconfirm').onclick = async () => { const { error } = await sb.from('rma').update({ is_draft:false }).eq('id', id); if (error) return toast(dbErr(error), true); toast('Taslak onaylandı'); await loadRma(); viewRmaForm(id); });
  q('#rdel') && (q('#rdel').onclick = async e => { if (!confirmInline(e.target, 'Silmek için tekrar bas')) return; const { error } = await sb.from('rma').delete().eq('id', id); if (error) return toast(dbErr(error), true); toast('RMA silindi'); await loadRma(); location.hash = '#/rma'; });
  q('#cf') && (q('#cf').onsubmit = e => {
    e.preventDefault(); return busy(e, async () => { const f = e.target; const amt = +f.amount.value;
    if (!f.amount.value || isNaN(amt)) return toast('Tutar gir', true);
    const row = { rma_id:id, kind:f.kind.value, direction:f.direction.value, amount:amt, currency:f.currency.value, fx_rate: f.fx_rate.value ? +f.fx_rate.value : null, doc_no:f.doc_no.value.trim()||null, doc_date:f.doc_date.value||null, note:f.note.value.trim()||null };
    if (row.currency !== 'TRY' && !row.fx_rate) toast('Kur girilmedi; TL toplamına sonra eklenecek', false);
    const { error } = await sb.from('rma_costs').insert(row); if (error) return toast(dbErr(error), true);
    toast('Masraf eklendi'); await loadRma(); await viewRmaForm(id); });
  });
  qa('[data-delc]').forEach(b => b.onclick = async () => { if (!confirmInline(b, 'Silmek için tekrar bas')) return; const { error } = await sb.from('rma_costs').delete().eq('id', +b.dataset.delc); if (error) return toast(dbErr(error), true); await loadRma(); viewRmaForm(id); });
}

// =====================================================================
// Stok (parçalar, BOM listeleri, PCB kartları, motor testleri) ve Alımlar
// app.js'teki ortak yardımcıları kullanır (sb, S, shell, q, qa, esc, toast, ...)
// =====================================================================
const canStock = () => can('production', 'stock', 'admin');
const canPurchase = () => can('production', 'stock', 'purchasing', 'orders', 'admin');
const STK_CAT = { mekanik:'Mekanik', elektronik:'Elektronik', komponent:'Komponent', hazir:'Hazır alınan', diger:'Diğer' };
const MOVE_R = { acilis:'Açılış', sayim:'Sayım', alim:'Alım', uretim:'Üretim', rma:'RMA', duzeltme:'Düzeltme', iade:'İade', diger:'Diğer' };
const PUR_ST = { talep:'Talep', onaylandi:'Onaylandı', proforma:'Proforma alındı', eft_bekliyor:'EFT bekliyor', siparis_verildi:'Sipariş verildi', alindi:'Teslim alındı', reddedildi:'Reddedildi', arsiv:'Eski / kapandı' };
const PUR_OPEN = ['talep', 'onaylandi', 'proforma', 'siparis_verildi', 'eft_bekliyor'];
const PUR_WAIT = PUR_OPEN.filter(x => x !== 'siparis_verildi'); // siparişi verilmiş (ödenmiş, yolda) talep açık talep sayılmaz, toplamlara girmez
const PUR_UNIT = ['Mekanik', 'Elektronik', 'SMD', 'Yazılım'];
const PUR_AREA = ['Üretim', 'ARGE', 'Sipariş', 'Tasarım', 'Ofis Kullanımı', 'Deneme'];
const BOM_KIND = { product:'Ürün', project:'Proje', pcb:'PCB dizgi' };
const SECT = { mekanik:'Mekanik', elektronik:'Elektronik', komponent:'Komponent', diger:'Diğer' };
const num0 = v => v == null || v === '' ? null : +String(v).replace(',', '.');
const fmtQ = n => n == null ? '—' : (+n).toLocaleString('tr-TR', { maximumFractionDigits: 2 });
const fmtMoney = (n, cur) => n == null || n === '' ? '—' : (+n).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) + ' ' + ({ TRY:'₺', USD:'$', EUR:'€' }[cur || 'TRY'] || esc(cur));
const PUR_PRE = ['talep','onaylandi','proforma','siparis_verildi','eft_bekliyor','reddedildi']; // "Alındı"dan bunlara dönülürse stok geri düşülür
const purPill = st => `<span class="pill pu-${st}">${PUR_ST[st] || st}</span>`;
// giriş kontrolü (Teslim alındı sonrası): sonuç Geçti / Kaldı / Şartlı kabul; bekliyorken stoğa girmez
const INS_ST = { bekliyor:'Kontrol bekliyor', gecti:'Geçti', kaldi:'Kaldı', sartli:'Şartlı kabul' };
const canIns = () => can('kalite', 'stock', 'admin');
const canSartli = () => can('kalite', 'admin', 'purchasing', 'stock');
// giriş kontrolü tek kayıttır: FR-KD-01 formu, alıma data.purchase_id ile bağlı; karar kaydedilince purchase_inspect ile stoğa işlenir
const KD = 'ACR-FR-KD-01', kdHref = qs => '#/kalite/i/' + KD + (qs ? '?' + qs : '');
const kdOnly = () => new RegExp('^#/kalite/i/' + KD + '(\\?|$)').test(location.hash);
const KD_RES = { 'Kabul':'gecti', 'Şartlı kabul':'sartli', 'Red':'kaldi' };
const kdRes = v => Object.keys(KD_RES).find(o => (v || {})['D. Karar:Sonuç:' + o]) || '';
async function viewInsList(){
  shell('giris-kontrol', '<div class="empty">Yükleniyor…</div>');
  const { data, error } = await sb.from('kys_records').select('id,record_no,label,status,data,updated_at,updated_by_name,created_by_name').eq('code', KD).eq('kind', 'form').order('id', { ascending:false });
  const R = data || [], P = S.insPending || [];
  const th = h => h.map(x => `<th class="nosort">${x}</th>`).join('');
  shell('giris-kontrol', `<div class="pagehead"><div><h1>Giriş kontrolleri</h1><p class="lede">Teslim alınan malzemenin giriş kontrolü FR-KD-01 formuyla yapılır; form kaydedilince karar stoğa işlenir (Kabul ve Şartlı kabul stoğa girer, Red girmez). Şartlı kabuller ayrıca Şartlı kabuller sayfasında listelenir.</p></div>
    <a class="btn" href="${kdHref()}" title="Alıma bağlı olmayan kontrol (ör. müşteriden gelen parça); stoğa dokunmaz">Alıma bağlı olmayan form</a></div>
    <h2>Kontrol bekleyen alımlar <span class="tcount">${P.length}</span></h2>
    ${P.length ? `<div class="tablewrap"><table><thead><tr>${th(['Malzeme', 'Tedarikçi', 'Adet', ''])}</tr></thead><tbody>${P.map(p => `<tr style="cursor:default"><td><a href="#/alimlar/${p.id}">${esc(p.item_name)}</a></td><td>${esc(supName(p.supplier_id) || p.supplier_text || '')}</td><td class="num">${p.qty == null ? '' : fmtQ(p.qty)}</td><td style="text-align:right"><a class="btn sm primary" href="${kdHref('alim=' + p.id)}">Formu doldur</a></td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Kontrol bekleyen alım yok.</p>'}
    <h2>Doldurulmuş formlar <span class="tcount">${R.length}</span></h2>
    ${error ? `<div class="empty">${esc(dbErr(error))}</div>` : R.length ? `<div class="tablewrap"><table><thead><tr>${th(['Kayıt no', 'Kayıt', 'Karar', 'Alım', 'Durum', 'Son değişiklik'])}</tr></thead><tbody>${R.map(r => { const pid = r.data && r.data.purchase_id, res = kdRes(r.data && r.data.v);
      return `<tr style="cursor:default"><td class="mono" style="white-space:nowrap"><a href="${kdHref('r=' + r.id)}">${esc(r.record_no || '')}</a></td><td>${esc(r.label || '')}</td><td>${res ? `<span class="${res === 'Red' ? 'late-txt' : res === 'Şartlı kabul' ? 'amber-txt' : 'ok-txt'}">${esc(res)}</span>` : '<span class="sub">—</span>'}</td><td>${pid ? `<a href="#/alimlar/${pid}">Alım #${pid}</a>` : '<span class="sub">alımsız</span>'}</td><td>${esc(r.status || '')}</td><td class="sub">${esc(r.updated_by_name || r.created_by_name || '')} · ${fmtDT(r.updated_at)}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="note">Henüz doldurulmuş form yok.</p>'}`);
}
const insPill = st => { if (!st) return ''; const c = st === 'sartli' || st === 'bekliyor' ? 'amber' : st === 'kaldi' ? 'red' : 'green'; return `<span class="pill" style="background:var(--${c}-soft);color:var(--${c})">${INS_ST[st]}</span>`; };
// Sipariş verildi (yolda) talebin termini: geçtiyse kırmızı
const etaTxt = p => { if (!p.expected_at) return '<div class="sub amber-txt">termin girilmemiş</div>'; const late = p.expected_at < today();
  return `<div class="sub${late ? ' late-txt' : ''}">termin ${fmtD(p.expected_at)}${late ? ` · ${days(p.expected_at, today())} gün gecikti` : ''}</div>`; };
const stkSel = (name, o, v, blank) => `<select name="${name}">${blank !== undefined ? `<option value="">${blank}</option>` : ''}${Object.entries(o).map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const arrSel = (name, arr, v, blank) => `<select name="${name}">${blank !== undefined ? `<option value="">${blank}</option>` : ''}${[...new Set([...(v && !arr.includes(v) ? [v] : []), ...arr])].map(x => `<option ${v === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`;

// ---------------------------------------------------------------- yükleme
async function loadStock(force){
  if (S.stockLoaded && !force) return;
  const [it, bm, su, pb, pl] = await Promise.all([
    sb.from('stock_items').select('*').order('name').range(0, 9999),
    sb.from('boms').select('*').order('kind').order('name'),
    sb.from('suppliers').select('id,name,kind,grp,blacklisted,blacklist_reason,approval').order('name'),
    sb.from('pcb_boards').select('*').order('pcb').order('version'),
    fetchAll(() => sb.from('bom_lines').select('item_id,bom_id').order('id')),
  ]);
  S.items = it.data || []; S.boms = bm.data || []; S.suppliers = su.data || []; S.pcbs = pb.data || [];
  const prodB = new Set(S.boms.filter(b => b.kind === 'product').map(b => b.id));
  S.prodItemIds = new Set((pl.data || []).filter(l => l.item_id != null && prodB.has(l.bom_id)).map(l => l.item_id));
  S.bomLineN = {}; (pl.data || []).forEach(l => S.bomLineN[l.bom_id] = (S.bomLineN[l.bom_id] || 0) + 1);
  S.stockLoaded = true;
}
async function loadPurCount(){
  const [r, k] = await Promise.all([sb.from('purchases').select('id,kind,item_name,project,qty,total,currency,urgency,status,requested_at,requester,requester_name,created_by,expected_at').in('status', PUR_OPEN).order('requested_at', { ascending:false }).range(0, 999),
    canIns() ? sb.from('purchases').select('id,item_name,qty,supplier_id,supplier_text,purchased_at').eq('inspection_status', 'bekliyor').order('purchased_at') : null]);
  S.purOpenList = r.error ? [] : (r.data || []);
  S.purOpen = S.purOpenList.filter(p => p.kind === 'alim' && PUR_WAIT.includes(p.status)).length;
  if (k) S.insPending = k.error ? [] : k.data || [];
}
const itemById = id => (S.items || []).find(i => i.id === id);
const supName = id => (S.suppliers || []).find(s => s.id === id)?.name || '';
const lowStock = i => i.qty != null && ((i.min_qty != null && +i.qty < +i.min_qty) || +i.qty <= 0);

// ---------------------------------------------------------------- PARÇALAR
// Mekanik ve elektronik stok ayrı sayfalar
// stok sayfası sekmeleri: liste ile sayım / giriş-çıkış aynı menü öğesinin altında
const stkTabs = (g, on) => canStock() ? `<div class="seg" style="margin-bottom:14px"><a class="segl ${on === 'l' ? 'on' : ''}" href="#/${STK_GRP[g].key}">Parça listesi</a><a class="segl ${on === 'u' ? 'on' : ''}" href="#/${STK_GRP[g].upd}">Sayım / giriş-çıkış</a></div>` : '';
const STK_GRP = { m:{ key:'mekanik-stok', upd:'mekanik-sayim', title:'Mekanik stok', cats:['mekanik','diger'], newCat:'mekanik' },
                  e:{ key:'elektronik-stok', upd:'elektronik-sayim', title:'Elektronik stok', cats:['elektronik','komponent','hazir'], newCat:'elektronik' } };
const grpOfCat = c => STK_GRP.e.cats.includes(c) ? 'e' : 'm';
const critical = i => i.qty != null && i.min_qty != null && +i.qty < +i.min_qty;
const stkStates = { m:{ cat:'all', q:'', bom:'', only:'' }, e:{ cat:'all', q:'', bom:'', only:'' } };
async function viewStock(g){
  if (yOn(g === 'e' ? 'elektronik-stok' : 'mekanik-stok')) return yStock(g);
  g = g === 'e' ? 'e' : 'm';
  const G = STK_GRP[g], s = stkStates[g];
  await loadStock(true);
  const lines = (await sb.from('bom_lines').select('bom_id,item_id').not('item_id', 'is', null).range(0, 9999)).data || [];
  const usedIn = {}; lines.forEach(l => { (usedIn[l.item_id] = usedIn[l.item_id] || new Set()).add(l.bom_id); });
  const hasImg = new Set(((await sb.from('stock_item_images').select('item_id').range(0, 9999)).data || []).map(x => x.item_id));
  const bomName = id => (S.boms.find(b => b.id === id) || {}).name || '';
  const I = S.items.filter(i => G.cats.includes(i.category));
  const cats = Object.fromEntries(G.cats.filter(c => I.some(i => i.category === c)).map(c => [c, STK_CAT[c]]));
  const val = I.filter(i => (i.currency || 'TRY') === 'TRY').reduce((a, i) => a + (+i.qty || 0) * (+i.unit_price || 0), 0);
  const nCrit = I.filter(critical).length;
  const boms = S.boms.filter(b => b.kind !== 'pcb' || g === 'e');
  // kritik / stoğu bitmiş kaleme tek tıkla talep: açık talebi olan seçilemez, tedarikçi ve fiyat son alımdan
  const canReq = canPurchase(), openP = new Set(), lastP = {}, sel = new Set();
  if (canReq) ((await sb.from('purchases').select('item_id,status,supplier_id,supplier_text,unit_price,currency').not('item_id', 'is', null).order('requested_at', { ascending:false }).range(0, 4999)).data || [])
    .forEach(p => { if (PUR_OPEN.includes(p.status)) openP.add(p.item_id); if (!lastP[p.item_id] && (p.supplier_id || p.supplier_text || p.unit_price != null)) lastP[p.item_id] = p; });
  const needReq = i => critical(i) || (i.qty != null && +i.qty <= 0);
  const reqQty = i => { let n = Math.max(1, (+i.min_qty || 0) - (+i.qty || 0)); if (+i.min_order > n) n = +i.min_order; if (+i.order_multiple > 0) n = Math.ceil(n / +i.order_multiple) * +i.order_multiple; return n; };
  shell(G.key, `<div class="pagehead"><div><h1>${G.title}</h1>${can('kalite', 'admin') ? '<p class="small noprint" style="margin:2px 0 6px">Müşteri mülkiyeti: <a href="#/kalite/i/ACR-FR-MM-02">hasar / kayıp bildirimleri (ACR-FR-MM-02)</a> · <a href="#/kalite/i/ACR-LS-MM-01">müşteri malzemesi listesi (ACR-LS-MM-01)</a></p>' : ''}<p class="lede">${g === 'm' ? 'Mekanik parçalar (talaşlı imalat, lazer, pleksi, rulman, bağlantı elemanı…).' : 'Elektronik parçalar, PCB komponentleri ve hazır alınan ürünler.'} Kod biçimi: TÜR-ÜRÜN-SIRA (ör. ${g === 'm' ? 'M-BBT-004' : 'E-STW-002, K-PCB-031'}). Sayım günü: her ayın ilk cuması${isCountDay() ? ' (bugün)' : ' · sonraki: ' + countDayTxt()}.</p></div>
    <div style="display:flex;gap:8px">${canStock() ? `<a class="btn primary" href="#/stok-yeni/${g}">Yeni parça</a>` : ''}</div></div>
  ${stkTabs(g, 'l')}${countBanner()}
  <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    <div class="kpi"><div class="v">${I.length}</div><div class="l">Parça kalemi</div><div class="d">${I.filter(i => i.qty == null).length} kalemde stok girilmemiş</div></div>
    <div class="kpi ${nCrit ? 'alert' : ''} kpi-click" id="kcrit" title="Kritik stokları göster"><div class="v">${nCrit}</div><div class="l">Kritik stok</div><div class="d">minimumun altında · göstermek için tıkla</div></div>
    <div class="kpi"><div class="v">${I.filter(i => i.qty != null && +i.qty <= 0).length}</div><div class="l">Stokta yok</div><div class="d">stok 0</div></div>
    <div class="kpi"><div class="v">${fmtTRY(val)}</div><div class="l">Stok değeri</div><div class="d">TL fiyatlı kalemler</div></div>
  </div>
  <div class="toolbar">${Object.keys(cats).length > 1 ? `<div class="seg" id="scat">${Object.entries({ all:'Tümü', ...cats }).map(([k, v]) => `<button data-c="${k}" class="${s.cat === k ? 'on' : ''}">${v}</button>`).join('')}</div>` : ''}
    <div class="seg" id="sonly">${[['', 'Hepsi'], ['crit', 'Kritik'], ['zero', 'Stok 0'], ['nil', 'Girilmemiş']].map(([k, v]) => `<button data-o="${k}" class="${s.only === k ? 'on' : ''}">${v}</button>`).join('')}</div>
    <input type="search" id="sq" placeholder="Ara: kod, ad, malzeme, tedarikçi, konum…" value="${esc(s.q)}">
    <select id="sbom"><option value="">Tüm ürünler / BOM'lar</option>${boms.map(b => `<option value="${b.id}" ${+s.bom === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
    ${canReq ? '<button class="btn primary" id="sreq" hidden></button>' : ''}</div>
  <div class="tablewrap" id="stbl"></div>`);
  const draw = () => {
    const ql = s.q.trim().toLocaleLowerCase('tr');
    const rows = I.filter(i => (s.cat === 'all' || i.category === s.cat) && (!s.bom || (usedIn[i.id] && usedIn[i.id].has(+s.bom)))
      && (!s.only || (s.only === 'crit' ? critical(i) : s.only === 'zero' ? i.qty != null && +i.qty <= 0 : i.qty == null))
      && (!ql || [i.code, i.name, i.mfr_no, i.material, i.process, i.supplier_text, supName(i.supplier_id), i.location, i.description].join(' ').toLocaleLowerCase('tr').includes(ql)))
      .sort((a, b) => (a.code || '').localeCompare(b.code || '', 'tr', { numeric:true }));
    const ck = i => !canReq ? '' : `<td class="ckc">${needReq(i) ? openP.has(i.id) ? '<a class="sub" href="#/alimlar" title="Bu parça için açık alım talebi var">talep açık</a>' : `<input type="checkbox" class="sck" value="${i.id}" ${sel.has(i.id) ? 'checked' : ''} aria-label="Talep için seç">` : ''}</td>`;
    q('#stbl').innerHTML = rows.length ? `<table><thead><tr>${canReq ? '<th class="nosort ckc"></th>' : ''}<th class="nosort">Kod</th><th class="nosort">Parça</th><th class="nosort num">Stok</th><th class="nosort num">Min</th><th class="nosort num">Birim fiyat</th><th class="nosort">Konum</th><th class="nosort">Tedarikçi</th><th class="nosort">Kullanıldığı yer</th></tr></thead><tbody>
      ${rows.slice(0, 600).map(i => `<tr data-iid="${i.id}">${ck(i)}<td class="mono" style="white-space:nowrap">${esc(i.code || '—')}</td><td><b style="font-weight:600">${esc(i.name)}</b>${hasImg.has(i.id) ? ' <span class="imgdot" title="Görseli var">◉</span>' : ''}${i.mfr_no ? `<div class="sub mono">${esc(i.mfr_no)}</div>` : ''}${i.material || i.process ? `<div class="sub opt">${esc([i.material, i.process].filter(Boolean).join(' · '))}</div>` : ''}</td>
        <td class="num"><b class="${critical(i) || (i.qty != null && +i.qty <= 0) ? 'late-txt' : ''}" style="font-size:15px">${i.qty == null ? '<span class="sub">—</span>' : fmtQ(i.qty)}</b> <span class="sub">${esc(i.unit || '')}</span></td>
        <td class="num sub">${i.min_qty == null ? '' : fmtQ(i.min_qty)}</td>
        <td class="num">${fmtMoney(i.unit_price, i.currency)}</td><td style="white-space:nowrap">${esc(i.location || '') || '<span class="sub">—</span>'}</td>
        <td><span class="clamp1">${esc(supName(i.supplier_id) || i.supplier_text || '') || '<span class="sub">—</span>'}</span></td>
        <td><span class="sub clamp1">${[...(usedIn[i.id] || [])].map(bomName).filter(Boolean).slice(0, 3).map(esc).join(', ')}${(usedIn[i.id] || new Set()).size > 3 ? '…' : ''}</span></td></tr>`).join('')}</tbody>
      <tfoot><tr class="tfoot"><td colspan="${canReq ? 9 : 8}">${rows.length} kalem${rows.length > 600 ? ' (ilk 600 gösteriliyor; aramayı daraltın)' : ''}</td></tr></tfoot></table>` : '<div class="empty">Kayıt yok.</div>';
    rowNav('#stbl tr[data-iid]', 'iid', 'stok');
    qa('#stbl .ckc').forEach(c => c.onclick = e => e.stopPropagation());
    qa('.sck').forEach(c => c.onchange = () => { c.checked ? sel.add(+c.value) : sel.delete(+c.value); reqBtn(); });
  };
  const reqBtn = () => { const b = q('#sreq'); if (!b) return; b.hidden = !sel.size; clearTimeout(b._ct); delete b.dataset.ok; b.textContent = `Seçilen ${sel.size} parça için talep aç`; };
  draw();
  q('#sreq') && (q('#sreq').onclick = e => busy(e.currentTarget, async () => {
    const it = S.items.filter(i => sel.has(i.id));
    if (!confirmTwice(e.target, `${it.length} talep açılacak — tekrar tıkla`)) return;
    const rowsIns = it.map(i => { const lp = lastP[i.id] || {}, n = reqQty(i), pr = lp.unit_price ?? i.unit_price ?? null;
      return { kind:'alim', item_name:i.name, item_id:i.id, qty:n, unit_price:pr, currency:lp.unit_price != null ? lp.currency || 'TRY' : i.currency || 'TRY', total:pr != null ? Math.round(n * pr * 100) / 100 : null,
        supplier_id:lp.supplier_id || i.supplier_id || null, supplier_text:lp.supplier_id || i.supplier_id ? null : lp.supplier_text || i.supplier_text || null, unit:g === 'm' ? 'Mekanik' : 'Elektronik', general_use:true,
        status:'talep', requester:S.profile.id, requester_name:S.profile.full_name || S.profile.email, source:'Kritik stok', note:`Kritik stok: stok ${fmtQ(i.qty)}${i.min_qty != null ? ', minimum ' + fmtQ(i.min_qty) : ''}` }; });
    const { error } = await sb.from('purchases').insert(rowsIns); if (error) return toast(dbErr(error), true);
    toast(`${rowsIns.length} alım talebi açıldı`); location.hash = '#/alimlar'; }));
  qa('#scat button').forEach(b => b.onclick = () => { s.cat = b.dataset.c; qa('#scat button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  const setOnly = v => { s.only = v; qa('#sonly button').forEach(x => x.classList.toggle('on', x.dataset.o === v)); draw(); };
  qa('#sonly button').forEach(b => b.onclick = () => setOnly(b.dataset.o));
  q('#kcrit').onclick = () => setOnly('crit');
  q('#sq').oninput = e => { s.q = e.target.value; draw(); };
  q('#sbom').onchange = e => { s.bom = e.target.value; draw(); };
}


const CODE_GRP = { BB:'Ball Balancing', BBT:'Ball Balancing Table', PEN:'Pendulum', STW:'Stewart', STP:'Stewart PRO', DLT:'Delta', C1D:'1-DOF', C2D:'2-DOF', ARM:'Robot kol', SMD:'SMD', SPR:'Sparkle', ORT:'Ortak (birden fazla ürün)', PCB:'PCB komponenti', GEN:'Genel / diğer' };
// ==== Atölye QR etiketi ====
// QR yalnız sayfanın linki: telefon kamerasıyla okutulur, girişli kullanıcıda kayıt açılır. Kütüphane yalnız etiket basılırken yüklenir.
let qrLib;
const qrLoad = () => qrLib = qrLib || new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js'; sc.onload = ok; sc.onerror = () => { qrLib = null; no(new Error('QR kütüphanesi yüklenemedi')); }; document.head.appendChild(sc); });
async function qrLabel(hash, title, sub){
  const w = window.open('', '_blank'); if (!w) return toast('Açılır pencereye izin verin', true);
  try { await qrLoad(); } catch (e) { w.close(); return toast(e.message, true); }
  const url = location.origin + location.pathname + hash, qr = qrcode(0, 'M'); qr.addData(url); qr.make();
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:auto;margin:6mm}body{font:12px Arial,sans-serif;margin:0}.l{display:flex;gap:3mm;align-items:center;width:62mm;border:1px dashed #bbb;padding:2mm}.l svg{width:24mm;height:24mm;flex:none}b{display:block;font-size:13px;word-break:break-word}small{color:#444}@media print{.l{border:0}}</style>
    <div class="l">${qr.createSvgTag({ cellSize:4, margin:0, scalable:true })}<div><b>${esc(title)}</b><small>${esc(sub || '')}</small></div></div><script>onload=()=>{print()}<\/script>`);
  w.document.close();
}
async function viewStockItem(id, g){
  await loadStock();
  let i = id ? (await sb.from('stock_items').select('*').eq('id', id).maybeSingle()).data : { category:g === 'e' ? 'elektronik' : 'mekanik', unit:'adet', currency:'TRY' };
  if (!i) return shell('mekanik-stok', `<h1>Parça bulunamadı</h1><p><a href="#/mekanik-stok">Mekanik stok</a> · <a href="#/elektronik-stok">Elektronik stok</a></p>`);
  const G = STK_GRP[grpOfCat(i.category)];
  const [mv, ln, pu, ci] = id ? await Promise.all([
    sb.from('stock_moves').select('*').eq('item_id', id).order('at', { ascending:false }).limit(100),
    sb.from('bom_lines').select('bom_id,qty_per,alt_group').eq('item_id', id),
    sb.from('purchases').select('id,requested_at,item_name,qty,unit_price,total,currency,status,supplier_text').eq('item_id', id).order('requested_at', { ascending:false }).limit(30),
    sb.from('purchase_inspections').select('purchase_id,deviation_note,qty,inspected_by_name,inspected_at').eq('item_id', id).eq('result', 'sartli').is('voided_at', null).order('inspected_at', { ascending:false }).limit(10),
  ]) : [{ data:[] }, { data:[] }, { data:[] }, { data:[] }];
  const ed = canStock(), v = k => esc(i[k] ?? '');
  const tx = (k, l, hint) => `<label class="f">${l}${hint ? ` <span class="hint">${hint}</span>` : ''}<input type="text" name="${k}" value="${v(k)}"></label>`;
  const nm = (k, l, hint) => `<label class="f">${l}${hint ? ` <span class="hint">${hint}</span>` : ''}<input type="number" step="any" name="${k}" value="${v(k)}"></label>`;
  shell(G.key, `<p><a href="#/${G.key}">← ${G.title}</a></p>
  <div class="pagehead"><div><h1>${id ? esc(i.name) : 'Yeni parça'} ${(ci.data || []).length ? insPill('sartli') : ''}</h1>${id ? `<p class="lede">${STK_CAT[i.category] || ''}${i.source ? ' · kaynak: ' + esc(i.source) : ''}</p>` : ''}</div>
    ${id ? `<div style="display:flex;gap:8px;align-items:center"><span class="stkbig ${lowStock(i) ? 'late-txt' : ''}">${i.qty == null ? '—' : fmtQ(i.qty)} <small>${esc(i.unit || '')}</small></span>
      <a class="btn" href="#/alim-yeni/i${i.id}">Alım talebi</a><button class="btn" id="iqr" type="button">QR etiketi</button>${can('admin') ? '<button class="btn danger" id="idel">Sil</button>' : ''}</div>` : ''}</div>
  <div class="grid sup-grid"><div>
    <form id="itf" class="fs" novalidate><fieldset ${ed ? '' : 'disabled'} class="plainfs">
      <div class="row ${i.code ? 'r2' : ''}">${tx('name', 'Parça adı')}${tx('code', 'Parça kodu', i.code ? 'TÜR-ÜRÜN-SIRA' : 'boş bırakılırsa otomatik verilir')}${i.code ? '' : `<label class="f">Kod grubu <span class="hint">hangi ürünün parçası</span><select name="grp">${Object.entries(CODE_GRP).map(([k, l]) => `<option value="${k}" ${k === (i.category === 'komponent' ? 'PCB' : 'ORT') ? 'selected' : ''}>${k} · ${esc(l)}</option>`).join('')}</select></label>`}</div>
      <div class="row">${'<label class="f">Tür' + stkSel('category', STK_CAT, i.category) + '</label>'}${tx('unit', 'Birim', 'adet, metre, kg')}${tx('location', 'Konum / raf')}</div>
      <div class="row">${id ? `<label class="f">Stok <span class="hint">değiştirmek için sağdaki kutuyu kullanın</span><input type="text" value="${i.qty == null ? '' : fmtQ(i.qty)}" disabled></label>` : nm('qty', 'Açılış stoğu')}${nm('min_qty', 'Minimum stok', 'altına düşünce uyarı')}${tx('mfr_no', 'Üretici no')}</div>
      <div class="row">${nm('order_multiple', 'Sipariş katı', 'ör. 20\'li paket; tedarik planı yuvarlar')}${nm('min_order', 'Minimum sipariş', 'tedarikçinin en az adedi')}${nm('lead_days', 'Teslim süresi (gün)', 'ör. Çin 35')}</div>
      <div class="row">${nm('unit_price', 'Birim fiyat')}<label class="f">Para birimi${stkSel('currency', { TRY:'TRY', USD:'USD', EUR:'EUR' }, i.currency || 'TRY')}</label><label class="f">Tedarikçi<select name="supplier_id"><option value="">—</option>${S.suppliers.map(s => `<option value="${s.id}" ${i.supplier_id === s.id ? 'selected' : ''}>${esc(s.name)}${s.blacklisted ? ' (kara liste)' : ''}</option>`).join('')}</select></label></div>
      <div class="row r2">${tx('material', 'Malzeme')}${tx('process', 'İmalat türü')}</div>
      ${tx('supplier_text', 'Tedarik notu', 'firma, link ya da açıklama')}${tx('link', 'Bağlantı')}
      <label class="f">Açıklama<textarea name="description" rows="2">${v('description')}</textarea></label>
      <label class="f">Not<textarea name="notes" rows="2">${v('notes')}</textarea></label>
      ${ed ? `<p><button class="btn primary">${id ? 'Kaydet' : 'Parçayı ekle'}</button></p>` : '<p class="note">Düzenlemek için Depo / Stok, Üretim ya da Yönetici rolü gerekir.</p>'}
    </fieldset></form>
    ${id ? `<section class="panel mt"><h2>Stok hareketleri</h2>${(mv.data || []).length ? `<div class="tablewrap"><table><thead><tr><th class="nosort">Tarih</th><th class="nosort">Neden</th><th class="nosort num">Değişim</th><th class="nosort num">Sonra</th><th class="nosort">Not</th><th class="nosort">Kim</th></tr></thead><tbody>${mv.data.map(m => `<tr><td>${fmtDT(m.at)}</td><td>${MOVE_R[m.reason] || esc(m.reason)}</td><td class="num ${m.delta < 0 ? 'late-txt' : 'ok-txt'}">${m.delta > 0 ? '+' : ''}${fmtQ(m.delta)}</td><td class="num">${fmtQ(m.qty_after)}</td><td>${esc(m.note || '')}</td><td class="sub">${esc(m.actor_name || '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Henüz hareket yok. Excel\'den gelen stok açılış değeri olarak duruyor.</p>'}</section>` : ''}
  </div><aside>
    ${id ? `<section class="panel imgpanel"><div id="iimg" class="note">Görsel yükleniyor…</div>${ed ? '<label class="btn sm" style="margin-top:8px">Görsel değiştir<input type="file" id="iimgf" accept="image/*" hidden></label>' : ''}</section>` : ''}
    ${id && ed ? `<section class="panel mt"><h2>Stok değiştir</h2><form id="mvf" class="fs plain" novalidate>
      <div class="seg" id="mvk" style="margin-bottom:10px"><button type="button" data-k="in" class="on">Giriş</button><button type="button" data-k="out">Çıkış</button><button type="button" data-k="set">Sayım</button></div>
      <label class="f"><span id="mvl">Gelen adet</span><input type="number" step="any" name="n" required></label>
      <label class="f">Neden${stkSel('reason', MOVE_R, 'alim')}</label>
      <label class="f">Not <span class="hint">ör. sipariş no, RMA no</span><input type="text" name="note"></label>
      <p><button class="btn primary">Uygula</button></p></form></section>` : ''}
    ${id ? `<section class="panel mt"><h2>Kullanıldığı BOM'lar</h2>${(ln.data || []).length ? `<ul class="sugg">${ln.data.map(l => { const b = S.boms.find(x => x.id === l.bom_id); return b ? `<li><a href="#/bom/${b.id}">${esc(b.name)}</a> · ürün başına ${fmtQ(l.qty_per)}${l.alt_group ? ' <span class="sub">(seçenekli)</span>' : ''}</li>` : ''; }).join('')}</ul>` : '<p class="note">Bir BOM\'da kullanılmıyor.</p>'}</section>
    ${(ci.data || []).length ? `<section class="panel mt"><h2>Şartlı kabul ${insPill('sartli')}</h2><ul class="sugg">${ci.data.map(c => `<li><a href="#/alimlar/${c.purchase_id}">${fmtD((c.inspected_at || '').slice(0, 10))}</a> · ${fmtQ(c.qty)} adet · <span class="amber-txt">${esc(c.deviation_note || '')}</span> <span class="sub">${esc(c.inspected_by_name || '')}</span></li>`).join('')}</ul></section>` : ''}
    <section class="panel mt"><h2>Alımlar</h2>${(pu.data || []).length ? `<ul class="sugg">${pu.data.map(p => `<li><a href="#/alimlar/${p.id}">${fmtD(p.requested_at)}</a> · ${fmtQ(p.qty)} adet · ${fmtMoney(p.total, p.currency)} ${purPill(p.status)}</li>`).join('')}</ul>` : '<p class="note">Bu parçaya bağlı alım yok.</p>'}</section>` : ''}
  </aside></div>`);
  if (id) sb.from('stock_item_images').select('mime,data').eq('item_id', id).maybeSingle().then(({ data }) => {
    const el = q('#iimg'); if (!el) return; el.innerHTML = data ? `<img src="data:${esc(data.mime)};base64,${esc(data.data)}" alt="${esc(i.name)}" class="partimg">` : 'Görsel yok.'; });
  q('#iimgf') && (q('#iimgf').onchange = async e => { const f = e.target.files[0]; if (!f) return;
    try { const im = await shrinkImage(f); const { error } = await sb.from('stock_item_images').upsert({ item_id:id, mime:im.mime, data:im.data, updated_at:new Date().toISOString() });
      if (error) return toast(dbErr(error), true); toast('Görsel kaydedildi'); q('#iimg').innerHTML = `<img src="data:${im.mime};base64,${im.data}" alt="" class="partimg">`; } catch (err) { toast(err.message, true); } });
  q('#itf').onsubmit = async e => {
    e.preventDefault(); const f = e.target, g = n => f[n] ? f[n].value.trim() : '';
    if (!g('name')) return toast('Parça adı boş olamaz', true);
    const o = { name:g('name'), code:g('code') || null, category:f.category.value, unit:g('unit') || 'adet', location:g('location') || null, min_qty:num0(g('min_qty')),
      mfr_no:g('mfr_no') || null, unit_price:num0(g('unit_price')), currency:f.currency.value, supplier_id:f.supplier_id.value ? +f.supplier_id.value : null,
      order_multiple:num0(g('order_multiple')) || null, min_order:num0(g('min_order')), lead_days:g('lead_days') ? Math.round(+g('lead_days')) : null, material:g('material') || null, process:g('process') || null, supplier_text:g('supplier_text') || null, link:g('link') || null, description:g('description') || null, notes:g('notes') || null };
    if (!o.code && f.grp) { const r = await sb.rpc('stock_next_code', { p_cat:o.category, p_grp:f.grp.value }); if (!r.error && r.data) o.code = r.data; }
    if (!id) {
      const start = num0(g('qty'));
      const { data, error } = await sb.from('stock_items').insert(o).select('id').single();
      if (error) return toast(dbErr(error), true);
      if (start) await sb.rpc('stock_move', { p_item:data.id, p_new_qty:start, p_reason:'acilis', p_note:'Açılış stoğu' });
      toast('Parça eklendi'); S.stockLoaded = false; location.hash = '#/stok/' + data.id; return;
    }
    const { error } = await sb.from('stock_items').update(o).eq('id', id);
    if (error) return toast(dbErr(error), true);
    toast('Kaydedildi'); S.stockLoaded = false; viewStockItem(id);
  };
  let mk = 'in';
  qa('#mvk button').forEach(b => b.onclick = () => { mk = b.dataset.k; qa('#mvk button').forEach(x => x.classList.toggle('on', x === b));
    q('#mvl').textContent = { in:'Gelen adet', out:'Çıkan adet', set:'Sayılan gerçek stok' }[mk];
    q('#mvf').reason.value = { in:'alim', out:'uretim', set:'sayim' }[mk]; });
  q('#mvf') && (q('#mvf').onsubmit = e => {
    e.preventDefault(); return busy(e, async () => { const f = e.target, n = num0(f.n.value);
    if (n == null || n < 0) return toast('Geçerli bir adet girin', true);
    const args = { p_item:id, p_reason:f.reason.value, p_note:f.note.value.trim() || null };
    if (mk === 'set') args.p_new_qty = n; else args.p_delta = mk === 'in' ? n : -n;
    const { error } = await sb.rpc('stock_move', args);
    if (error) return toast(dbErr(error), true);
    toast('Stok güncellendi'); S.stockLoaded = false; await viewStockItem(id); });
  });
  q('#iqr') && (q('#iqr').onclick = () => qrLabel('#/stok/' + i.id, i.name, [i.code, i.location].filter(Boolean).join(' · ')));
  q('#idel') && (q('#idel').onclick = async () => { const b = q('#idel'); if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'Emin misin? Tekrar bas'; return; }
    const { error } = await sb.from('stock_items').delete().eq('id', id); if (error) return toast(dbErr(error), true); toast('Silindi'); S.stockLoaded = false; location.hash = '#/' + G.key; });
}

// ---------------------------------------------------------------- STOK GÜNCELLEME (mekanik / elektronik ayrı; sayım / giriş / çıkış)
const sgStates = { m:{ cat:'all', q:'', bom:'', mode:'sayim', only:'' }, e:{ cat:'all', q:'', bom:'', mode:'sayim', only:'' } };
async function viewStockUpdate(g, arg){
  g = g === 'e' ? 'e' : 'm';
  if (!canStock()) return viewStock(g);
  const G = STK_GRP[g], s = sgStates[g];
  if (arg === 'eksik') s.only = 'uncounted';
  await loadStock(true);
  const m0 = new Date(); m0.setDate(1); m0.setHours(0, 0, 0, 0);
  const counted = new Set(((await sb.from('stock_moves').select('item_id').eq('reason', 'sayim').gte('at', m0.toISOString()).range(0, 9999)).data || []).map(x => x.item_id));
  const lines = (await sb.from('bom_lines').select('bom_id,item_id').not('item_id', 'is', null).range(0, 9999)).data || [];
  const inBom = {}; lines.forEach(l => (inBom[l.bom_id] = inBom[l.bom_id] || new Set()).add(l.item_id));
  const I = S.items.filter(i => G.cats.includes(i.category)), changed = new Map();
  const cats = Object.fromEntries(G.cats.filter(c => I.some(i => i.category === c)).map(c => [c, STK_CAT[c]]));
  const MODES = { sayim:['Sayım', 'Sayılan gerçek adet'], giris:['Giriş', 'Gelen adet'], cikis:['Çıkış', 'Çıkan adet'] };
  shell(G.key, `<div class="pagehead"><div><h1>${G.title}</h1><p class="lede">Yalnızca doldurduğunuz satırlar kaydedilir; her biri parçanın hareket geçmişine işlenir. Bu sayfada yalnızca ${g === 'm' ? 'mekanik' : 'elektronik, komponent ve hazır alınan'} parçalar var. Sayım günü her ayın ilk cuması${isCountDay() ? ' — <b>bugün</b>' : ' · sonraki: ' + countDayTxt()}. Depo sorumlularına (Depo / Stok rolü) e-posta ile: bir gün önce 14:00'te hatırlatma, sayım günü 09:00'da bildirim, 18:00'de sayılmayan parça özeti.</p></div></div>
  ${stkTabs(g, 'u')}${countBanner()}
  <div class="toolbar"><div class="seg" id="sgm">${Object.entries(MODES).map(([k, v]) => `<button data-m="${k}" class="${s.mode === k ? 'on' : ''}">${v[0]}</button>`).join('')}</div>
    ${Object.keys(cats).length > 1 ? `<div class="seg" id="sgc">${Object.entries({ all:'Tümü', ...cats }).map(([k, v]) => `<button data-c="${k}" class="${s.cat === k ? 'on' : ''}">${v}</button>`).join('')}</div>` : ''}
    <div class="seg" id="sgo">${[['', 'Hepsi'], ['uncounted', 'Bu ay sayılmadı'], ['crit', 'Kritik'], ['nil', 'Girilmemiş']].map(([k, v]) => `<button data-o="${k}" class="${s.only === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>
  <div class="toolbar"><input type="search" id="sgq" placeholder="Ara: kod, ad, konum…" value="${esc(s.q)}">
    <select id="sgb"><option value="">Tüm parçalar</option>${S.boms.filter(b => b.kind !== 'pcb' || g === 'e').map(b => `<option value="${b.id}" ${+s.bom === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
    <input type="text" id="sgn" placeholder="Not (ör. Kasım 2026 sayımı, ACRPO-540 girişi)" style="max-width:340px"></div>
  <p class="note" id="sgprog"></p>
  <div class="tablewrap" id="sgt"></div>
  <div class="savebar" id="sgbar" hidden><span id="sgcnt"></span><button class="btn" id="sgclr">Temizle</button><button class="btn primary" id="sgsave">Kaydet</button></div>`);
  const afterTxt = (i, v) => { if (v == null) return ''; const cur = +i.qty || 0, n = s.mode === 'sayim' ? v : s.mode === 'giris' ? cur + v : cur - v, d = n - cur;
    return `<b>${fmtQ(n)}</b> <span class="sub ${d < 0 ? 'late-txt' : 'ok-txt'}">${d > 0 ? '+' : ''}${fmtQ(d)}</span>`; };
  const bar = () => { q('#sgbar').hidden = !changed.size; q('#sgcnt').textContent = `${changed.size} parça değişecek (${MODES[s.mode][0]})`; };
  const draw = () => {
    const ql = s.q.trim().toLocaleLowerCase('tr');
    const rows = I.filter(i => (s.cat === 'all' || i.category === s.cat) && (!s.bom || (inBom[+s.bom] && inBom[+s.bom].has(i.id)))
      && (!s.only || (s.only === 'crit' ? critical(i) : s.only === 'uncounted' ? !counted.has(i.id) : i.qty == null))
      && (!ql || [i.name, i.code, i.mfr_no, i.location].join(' ').toLocaleLowerCase('tr').includes(ql)))
      .sort((a, b) => (a.code || '').localeCompare(b.code || '', 'tr', { numeric:true }));
    const nc = I.filter(i => counted.has(i.id)).length;
    q('#sgprog').innerHTML = `${MONTHS_LONG[new Date().getMonth()]} sayımı: <b>${nc} / ${I.length}</b> parça sayıldı${nc < I.length ? ` · ${I.length - nc} kaldı` : ' · tamam ✓'}`;
    q('#sgt').innerHTML = rows.length ? `<table><thead><tr><th class="nosort">Kod</th><th class="nosort">Parça</th><th class="nosort">Konum</th><th class="nosort num">Mevcut</th><th class="nosort num">Min</th><th class="nosort num">${MODES[s.mode][1]}</th><th class="nosort num">Sonra</th></tr></thead><tbody>
      ${rows.slice(0, 500).map(i => { const v = changed.get(i.id);
        return `<tr data-i="${i.id}" style="cursor:default"><td class="mono" style="white-space:nowrap">${esc(i.code || '—')}</td><td><b style="font-weight:600">${esc(i.name)}</b>${i.mfr_no ? ` <span class="sub mono">${esc(i.mfr_no)}</span>` : ''}${counted.has(i.id) ? ' <span class="sub ok-txt" title="Bu ay sayıldı">✓ sayıldı</span>' : ''}</td><td class="sub">${esc(i.location || '')}</td>
        <td class="num ${lowStock(i) ? 'late-txt' : ''}">${i.qty == null ? '—' : fmtQ(i.qty)} <span class="sub">${esc(i.unit || '')}</span></td><td class="num sub">${i.min_qty == null ? '' : fmtQ(i.min_qty)}</td>
        <td class="num"><input type="number" step="any" min="0" class="sgin" value="${v ?? ''}" aria-label="${esc(i.name)}"></td><td class="num sgafter">${afterTxt(i, v)}</td></tr>`; }).join('')}</tbody>
      <tfoot><tr class="tfoot"><td colspan="7">${rows.length} kalem</td></tr></tfoot></table>` : '<div class="empty">Kayıt yok.</div>';
    qa('.sgin').forEach(inp => inp.oninput = () => { const tr = inp.closest('tr'), id = +tr.dataset.i, v = num0(inp.value);
      if (v == null) changed.delete(id); else changed.set(id, v); q('.sgafter', tr).innerHTML = afterTxt(itemById(id), v); bar(); });
  };
  draw();
  qa('#sgm button').forEach(b => b.onclick = () => { s.mode = b.dataset.m; qa('#sgm button').forEach(x => x.classList.toggle('on', x === b)); draw(); bar(); });
  qa('#sgc button').forEach(b => b.onclick = () => { s.cat = b.dataset.c; qa('#sgc button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  qa('#sgo button').forEach(b => b.onclick = () => { s.only = b.dataset.o; qa('#sgo button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  q('#sgq').oninput = e => { s.q = e.target.value; draw(); };
  q('#sgb').onchange = e => { s.bom = e.target.value; draw(); };
  q('#sgclr').onclick = () => { changed.clear(); draw(); bar(); };
  q('#sgsave').onclick = async () => { const b = q('#sgsave'); b.disabled = true; b.textContent = 'Kaydediliyor…'; let n = 0, err = null;
    const note = q('#sgn').value.trim() || null, reason = { sayim:'sayim', giris:'alim', cikis:'uretim' }[s.mode];
    for (const [id, v] of changed) { const args = { p_item:id, p_reason:reason, p_note:note };
      if (s.mode === 'sayim') args.p_new_qty = v; else args.p_delta = s.mode === 'giris' ? v : -v;
      const { error } = await sb.rpc('stock_move', args); if (error) { err = error; break; } n++; }
    S.stockLoaded = false;
    if (err) { [...changed.keys()].slice(0, n).forEach(k => changed.delete(k)); b.disabled = false; b.textContent = 'Kaydet';
      toast(`${n} parça kaydedildi; kalanlar kaydedilemedi: ${dbErr(err)}`, true); await loadStock(true); draw(); bar(); return; }
    toast(`${n} parça güncellendi`); viewStockUpdate(g); };
  if (arg === 'eksik') history.replaceState(null, '', '#/' + G.upd);
}

// görseli tarayıcıda küçült (en fazla 480 px, webp)
function shrinkImage(file){
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 480 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/webp', 0.75); URL.revokeObjectURL(img.src); res({ mime:url.slice(5, url.indexOf(';')), data:url.slice(url.indexOf(',') + 1) }); };
    img.onerror = () => rej(new Error('Görsel okunamadı')); img.src = URL.createObjectURL(file); });
}

// ---------------------------------------------------------------- BOM LİSTELERİ
// üretilebilir adet: her satır için floor(stok / ürün başı); seçenekli gruplarda en iyisi; en düşük satır belirler
function bomBuildable(lines){
  const by = {}; const solo = [];
  lines.forEach(l => { if (l.stock_qty == null) return; const c = Math.floor((+l.stock_qty) / (+l.qty_per || 1)); if (l.alt_group) by[l.alt_group] = Math.max(by[l.alt_group] ?? -1, c); else solo.push(c); });
  const all = [...solo, ...Object.values(by)];
  return all.length ? Math.max(0, Math.min(...all)) : null;
}
async function viewBomList(sec){
  if (!sec && yOn('bom')) return yBom();
  await loadStock(true);
  const L = (await sb.from('v_bom_lines').select('bom_id,qty_per,stock_qty,alt_group,price,item_id,pcb_board_id').range(0, 9999)).data || [];
  const by = {}; L.forEach(l => (by[l.bom_id] = by[l.bom_id] || []).push(l));
  const card = b => { const ls = by[b.id] || [], mx = bomBuildable(ls), cost = ls.reduce((a, l) => a + (+l.price || 0) * (+l.qty_per || 0), 0), unk = ls.filter(l => l.stock_qty == null).length;
    const deal = b.deal_id ? S.deals.find(d => d.id === b.deal_id) : null;
    return `<a class="bomcard${mx === 0 ? ' is-zero' : ''}" href="#/bom/${b.id}"><b>${esc(b.name)}</b>
      <span class="sub">${!ls.length && b.kind === 'product' ? '<span class="pill amber-txt">boş</span> ' : ''}${ls.length} kalem${b.kind === 'product' && b.meta && b.meta.hazir_urun_stok != null ? ` · hazır ürün ${fmtQ(b.meta.hazir_urun_stok)}` : ''}${deal ? ' · ' + esc(refNo(deal)) : ''}${b.status !== 'aktif' ? ' · ' + esc(b.status) : ''}</span>
      <span class="bc-row"><span>Üretilebilir</span><b class="${mx === 0 ? 'late-txt' : ''}">${mx == null ? '—' : fmtQ(mx)}</b></span>
      ${cost ? `<span class="bc-row"><span>Kalem maliyeti</span><b>${fmtTRY(cost)}</b></span>` : ''}${unk ? `<span class="sub">${unk} kalemde stok girilmemiş</span>` : ''}</a>`; };
  const group = (k, title, hint) => { const bs = S.boms.filter(b => b.kind === k); return `<section class="mt"><div class="board-head"><h2 style="margin:0">${title} <span class="tcount">${bs.length}</span></h2>${hint || ''}</div>
    ${bs.length ? `<div class="bomgrid">${bs.map(card).join('')}</div>` : '<p class="note">Henüz yok.</p>'}</section>`; };
  shell(sec === 'proje' ? 'bom-proje' : 'bom', `<div class="pagehead"><div><h1>BOM listesi</h1><p class="lede">Ürünlerin, projelerin ve PCB'lerin parça listeleri. "Üretilebilir" = mevcut stokla kaç adet çıkar.</p></div>
    ${canStock() ? '<a class="btn primary" href="#/bom-yeni">Yeni proje BOM\'u</a>' : ''}</div>
    ${sec === 'proje' ? group('project', 'Proje BOM\'ları') + group('product', 'Ürünler') : group('product', 'Ürünler') + group('project', 'Proje BOM\'ları', canStock() ? '<a href="#/bom-yeni">+ Yeni proje BOM\'u</a>' : '')}
    ${group('pcb', 'PCB dizgi listeleri', '<a href="#/pcb">PCB kart stokları →</a>')}`);
}

const bomTabs = {};
async function viewBom(id){
  await loadStock();
  const [br, lr] = await Promise.all([sb.from('boms').select('*').eq('id', id).maybeSingle(), sb.from('v_bom_lines').select('*').eq('bom_id', id).order('section').order('sort')]);
  const b = br.data; if (!b) return shell('bom', `<h1>BOM bulunamadı</h1><p><a href="#/bom">BOM listesine dön</a></p>`);
  const L = lr.data || [], ed = canStock();
  { const mr = await sb.from('bom_lines').select('id,mtbf_hours').eq('bom_id', id), mm = new Map((mr.data || []).map(x => [x.id, x.mtbf_hours])); L.forEach(l => l.mtbf_hours = mm.get(l.id) ?? null); }
  // seri sistem: λ = Σ adet / MTBF; yalnız MTBF girilen, seçenek grubunda olmayan kalemler
  const mtbfTxt = () => { const base = L.filter(l => !l.alt_group), w = base.filter(l => +l.mtbf_hours > 0); if (!w.length) return '';
    return ` · Seri sistem MTBF ≈ <b>${fmtQ(Math.round(1 / w.reduce((a, l) => a + (+l.qty_per || 1) / +l.mtbf_hours, 0)))} saat</b> <span class="sub">(${w.length} / ${base.length} kalemde veri var; mekanik + elektronik)</span>`; };
  let N = +b.qty_to_build || 1;
  // sipariş: adres çubuğundan (?siparis=) ya da BOM'un kendi siparişi; adet siparişin bu ürün kaleminden dolar (elle değiştirilebilir), talepler siparişe bağlanır
  const qpar = new URLSearchParams(location.hash.split('?')[1] || '');
  let selDeal = +qpar.get('siparis') || b.deal_id || null;
  const dealQty = did => { const dd = S.deals.find(x => x.id === did); return dd && b.product_code ? +((dd.items || {})[b.product_code]) || null : null; };
  if (qpar.get('siparis') && dealQty(selDeal)) N = dealQty(selDeal);
  const deal = b.deal_id ? S.deals.find(d => d.id === b.deal_id) : null;
  const mx = bomBuildable(L);
  const meta = b.meta || {};
  const navActive = b.kind === 'product' ? 'bom-p' + b.id : b.kind === 'project' ? 'bom-proje' : 'bom';
  const secG = sc => ['elektronik', 'komponent'].includes(sc) ? 'e' : 'm', TABN = { m:'Mekanik', e:'Elektronik' };
  const cntG = { m:L.filter(l => secG(l.section) === 'm').length, e:L.filter(l => secG(l.section) === 'e').length };
  let tab = bomTabs[id] && cntG[bomTabs[id]] ? bomTabs[id] : cntG.m ? 'm' : 'e';
  shell(navActive, `<p><a href="#/bom">← BOM listesi</a></p>
  <div class="pagehead"><div><h1>${esc(b.name)}</h1><p class="lede">${BOM_KIND[b.kind]} BOM'u${b.product_code ? ' · ' + esc(prodName(b.product_code)) : ''}${deal ? ` · sipariş <a href="#/kayit/${deal.id}">${esc(refNo(deal))}</a> ${esc(custName(deal))}` : ''}${b.source ? ' · kaynak: ' + esc(b.source) : ''}</p></div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><a class="btn" href="#/alimlar" id="bpur">Alımları</a>${ed && b.kind !== 'pcb' ? '<a class="btn" href="#/bom-yeni/k' + b.id + '">Kopyasıyla proje BOM\'u aç</a>' : ''}${ed && (b.kind === 'project' || can('admin')) ? '<button class="btn danger" id="bdel">Sil</button>' : ''}</div></div>
  <div class="f" id="bomdealbox" style="max-width:620px;margin-bottom:10px"><span>Sipariş <span class="hint">eksik malzeme talepleri bu siparişe bağlanır; adet siparişin ürün kaleminden dolar</span></span>${cbxHtml('bomdeal', dealPickItems(), selDeal, { label:'Sipariş', ph:'Sipariş no, müşteri ya da açıklama yaz…' })}</div>
  <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    <div class="kpi ${mx === 0 ? 'alert' : ''}"><div class="v">${mx == null ? '—' : fmtQ(mx)}</div><div class="l">Mevcut stokla üretilebilir</div><div class="d">en az stoklu kalem belirler</div></div>
    <div class="kpi"><div class="l">Hesaplanacak adet</div><div class="v"><input type="number" min="1" step="1" id="bn" value="${N}" class="kpi-in"></div><div class="d">eksikler buna göre</div></div>
    <div class="kpi" id="kmiss"></div><div class="kpi" id="kcost"></div></div>
  ${meta.navlun || meta.paketleme ? `<p class="note">Navlun: Avrupa ${esc(meta.navlun?.avrupa || '—')} · Amerika ${esc(meta.navlun?.amerika || '—')} · Asya ${esc(meta.navlun?.asya || '—')}${meta.paketleme ? ' · Paketleme: ' + esc(meta.paketleme) : ''}${meta.kur ? ' · Kur: ' + esc(meta.kur) : ''} <span class="sub">(BOMLIST maliyet sayfasından)</span></p>` : ''}
  ${meta.hazir_urun_stok != null ? `<p class="note">Excel özetine göre hazır ürün stoğu: <b>${fmtQ(meta.hazir_urun_stok)}</b>${meta.uretilmesi_gereken != null ? ` · üretilmesi gereken: <b>${fmtQ(meta.uretilmesi_gereken)}</b>` : ''}</p>` : ''}
  ${cntG.m && cntG.e ? `<div class="toolbar"><div class="seg" id="btab">${['m', 'e'].map(k => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${TABN[k]} <span class="sub">${cntG[k]}</span></button>`).join('')}</div><span class="sub">Mekanik ve elektronik kalemler ayrı listelenir; eksik ve maliyet seçili bölüm için hesaplanır.</span></div>` : ''}
  <div class="tablewrap" id="btbl"></div>
  ${ed ? `<section class="panel mt"><h2>Kalem ekle</h2><form id="blf" class="fs plain" novalidate><div class="row r4">
    <label class="f" style="grid-column:span 2">Parça <span class="hint">stoktan seçin ya da yeni ad yazın</span><input type="text" name="nm" list="itemlist" autocomplete="off"></label>
    <label class="f">Ürün başına adet<input type="number" step="any" name="qp" value="1"></label><label class="f">Bölüm${stkSel('sec', SECT, b.kind === 'pcb' ? 'komponent' : tab === 'e' ? 'elektronik' : 'mekanik')}</label></div>
    <div class="row r2"><label class="f">Birim fiyat <span class="hint">stokta yoksa</span><input type="number" step="any" name="pr"></label><label class="f">Not<input type="text" name="nt"></label></div>
    <p><button class="btn primary">Ekle</button></p></form><datalist id="itemlist">${S.items.map(i => `<option value="${esc(i.name)}">`).join('')}</datalist></section>` : ''}
  <section class="panel mt"><h2>Bilgiler</h2><form id="bmf" class="fs plain" novalidate><fieldset ${ed ? '' : 'disabled'} class="plainfs"><div class="row r2">
    <label class="f">Ad<input type="text" name="name" value="${esc(b.name)}"></label>
    <label class="f">Durum${stkSel('status', { aktif:'Aktif', taslak:'Taslak', tamamlandi:'Tamamlandı', iptal:'İptal' }, b.status)}</label></div>
    ${b.kind === 'project' ? `<label class="f">Bağlı sipariş<select name="deal_id"><option value="">—</option>${S.deals.filter(d => d.order_no).sort((x, y) => (y.order_no || '').localeCompare(x.order_no || '')).map(d => `<option value="${d.id}" ${b.deal_id === d.id ? 'selected' : ''}>${esc(d.order_no)} · ${esc(custName(d))}</option>`).join('')}</select></label>` : ''}
    <label class="f">Not<textarea name="notes" rows="2">${esc(b.notes || '')}</textarea></label>${ed ? '<p><button class="btn">Kaydet</button></p>' : ''}</fieldset></form></section>
  ${ed && b.kind !== 'pcb' ? `<section class="panel mt"><h2>Üretim kaydı</h2><p class="note" style="margin-top:0">Üretilen adet kadar, stok takibi olan kalemler stoktan düşülür (seçenekli gruplarda seçtiğiniz kalem). Geri almak için parçada "Giriş" yapılabilir.</p>
    <form id="bpf" class="fs plain" novalidate><div class="row r2"><label class="f">Üretilen adet<input type="number" min="1" step="1" name="n" value="1"></label><label class="f">Not <span class="hint">ör. sipariş no</span><input type="text" name="note" value="${deal ? esc(refNo(deal)) : ''}"></label></div>
    <div id="altpick"></div><p><button class="btn">Stoktan düş</button></p></form></section>` : ''}`);
  const groups = [...new Set(L.filter(l => l.alt_group).map(l => l.alt_group))];
  const draw = () => {
    const LT = L.filter(l => secG(l.section) === tab);
    const rows = LT.map(l => { const need = (+l.qty_per || 0) * N, short = l.stock_qty == null ? null : Math.max(0, need - (+l.stock_qty));
      return { ...l, need, short: l.alt_group ? (L.filter(x => x.alt_group === l.alt_group).some(x => x.stock_qty != null && +x.stock_qty >= (+x.qty_per || 0) * N) ? 0 : short) : short }; });
    const missing = rows.filter(r => r.short > 0 && !r.alt_group).length + groups.filter(g => rows.some(r => r.alt_group === g) && rows.filter(r => r.alt_group === g).every(r => r.short > 0)).length;
    const cost = rows.reduce((a, r) => a + (r.alt_group ? 0 : (+r.price || 0) * r.need), 0);
    q('#kmiss').className = 'kpi' + (missing ? ' alert' : ''); q('#kmiss').innerHTML = `<div class="v">${missing}</div><div class="l">Eksik kalem${cntG.m && cntG.e ? ' · ' + TABN[tab] : ''} (${N} adet için)</div><div class="d">${missing ? '<a href="#" id="mkpur">Eksikler için alım talebi aç</a>' : 'Stok yeterli'}</div>`;
    q('#kcost').innerHTML = `<div class="v">${fmtTRY(cost)}</div><div class="l">${cntG.m && cntG.e ? TABN[tab] + ' maliyeti' : 'Kalem maliyeti'} (${N} adet)</div><div class="d">seçenekli kalemler hariç</div>`;
    const sec = [...new Set(rows.map(r => r.section))];
    q('#btbl').innerHTML = `<table><thead><tr><th class="nosort">Kalem</th><th class="nosort num">Ürün başı</th><th class="nosort num">Gereken</th><th class="nosort num">Stok</th><th class="nosort num">Eksik</th><th class="nosort num">Birim fiyat</th><th class="nosort num" title="Arızalar arası ortalama süre, saat (üretici verisi)">MTBF saat</th><th class="nosort">Konum / tedarik</th>${ed ? '<th class="nosort"></th>' : ''}</tr></thead><tbody>
      ${sec.map(sname => `<tr class="secrow"><td colspan="${ed ? 9 : 8}">${SECT[sname] || sname}</td></tr>` + rows.filter(r => r.section === sname).map(r => `<tr data-lid="${r.id}">
        <td>${r.item_id ? `<a href="#/stok/${r.item_id}">${esc(r.name)}</a>` : r.pcb_board_id ? `<a href="#/pcb">${esc(r.name)}</a> <span class="sub">PCB</span>` : esc(r.name || '')}${r.alt_group ? `<div class="sub">seçenek: ${esc(r.alt_group)}</div>` : ''}${r.notes ? `<div class="sub opt">${esc(r.notes)}</div>` : ''}</td>
        <td class="num">${ed ? `<input type="number" step="any" class="qpin" value="${r.qty_per}" aria-label="Ürün başına adet">` : fmtQ(r.qty_per)}</td><td class="num">${fmtQ(r.need)}</td>
        <td class="num">${r.stock_qty == null ? '<span class="sub">takip yok</span>' : fmtQ(r.stock_qty)}</td>
        <td class="num">${r.short == null ? '' : r.short > 0 ? `<b class="late-txt">${fmtQ(r.short)}</b>` : '<span class="ok-txt">✓</span>'}</td>
        <td class="num">${fmtMoney(r.price)}</td><td class="num">${ed ? `<input type="number" step="any" min="0" class="pcin mtin" value="${r.mtbf_hours ?? ''}" aria-label="MTBF saat">` : r.mtbf_hours != null ? fmtQ(r.mtbf_hours) : ''}</td><td><span class="sub">${esc([r.location, r.supplier_text].filter(Boolean).join(' · '))}</span></td>
        ${ed ? '<td><button class="btn sm ldel" title="Kalemi çıkar" aria-label="Kalemi çıkar">Çıkar</button></td>' : ''}</tr>`).join('')).join('')}</tbody>
      <tfoot><tr class="tfoot"><td colspan="${ed ? 9 : 8}">${LT.length} kalem${cntG.m && cntG.e ? ' · ' + TABN[tab] : ''}${mtbfTxt()}</td></tr></tfoot></table>`;
    qa('.mtin').forEach(inp => inp.onchange = async () => { const lid = +inp.closest('tr').dataset.lid, v = num0(inp.value); if (v != null && !(v > 0)) return toast('MTBF sıfırdan büyük olmalı', true);
      const { error } = await sb.from('bom_lines').update({ mtbf_hours:v }).eq('id', lid); if (error) return toast(dbErr(error), true); L.find(x => x.id === lid).mtbf_hours = v; toast('Güncellendi'); draw(); });
    qa('.qpin').forEach(inp => inp.onchange = async () => { const lid = +inp.closest('tr').dataset.lid, v = num0(inp.value);
      const { error } = await sb.from('bom_lines').update({ qty_per:v || 1 }).eq('id', lid); if (error) return toast(dbErr(error), true); const l = L.find(x => x.id === lid); l.qty_per = v || 1; toast('Güncellendi'); draw(); });
    qa('.ldel').forEach(btn => btn.onclick = async () => { const lid = +btn.closest('tr').dataset.lid;
      if (!btn.dataset.ok) { btn.dataset.ok = 1; btn.textContent = 'Emin?'; return; }
      const { error } = await sb.from('bom_lines').delete().eq('id', lid); if (error) return toast(dbErr(error), true); L.splice(L.findIndex(x => x.id === lid), 1); S.stockLoaded = false; toast('Çıkarıldı'); draw(); });
    q('#mkpur') && (q('#mkpur').onclick = e => { e.preventDefault(); return busy(e.currentTarget, async () => {
      const miss = rows.filter(r => r.short > 0 && (!r.alt_group || !rows.filter(x => x.alt_group === r.alt_group).some(x => !x.short)));
      const pick = miss.filter((r, i, a) => !r.alt_group || a.findIndex(x => x.alt_group === r.alt_group) === i);
      if (!confirmTwice(e.target, `${pick.length} kalem için talep açılacak — tekrar tıkla`)) return;
      const rowsIns = pick.map(r => ({ item_name:r.name, item_id:r.item_id, qty:r.short, unit_price:r.price, unit:secG(r.section) === 'm' ? 'Mekanik' : 'Elektronik', area:'Üretim',
        project:b.name + (selDeal && S.deals.find(x => x.id === selDeal) ? ' · ' + refNo(S.deals.find(x => x.id === selDeal)) : ''), deal_id:selDeal || null, bom_id:b.id, status:'talep', requester:S.profile.id, requester_name:S.profile.full_name || S.profile.email, note:`BOM eksiği (${N} adet için)` }));
      const { error } = await sb.from('purchases').insert(rowsIns); if (error) return toast(dbErr(error), true);
      toast(`${rowsIns.length} alım talebi açıldı`); location.hash = '#/alimlar'; }); });
  };
  draw();
  qa('#btab button').forEach(bt => bt.onclick = () => { tab = bomTabs[id] = bt.dataset.t; qa('#btab button').forEach(x => x.classList.toggle('on', x === bt)); if (q('#blf')) q('#blf').sec.value = b.kind === 'pcb' ? 'komponent' : tab === 'e' ? 'elektronik' : 'mekanik'; draw(); });
  q('#bpur').onclick = () => { purState.bom = String(id); purState.tab = 'all'; };
  cbxBind(q('#bomdealbox'), 'bomdeal', () => dealPickItems(), (bx, it) => { selDeal = it ? it.v : null; const nq = selDeal ? dealQty(selDeal) : null; if (nq) { N = nq; q('#bn').value = N; draw(); } });
  q('#bn').onchange = async e => { N = Math.max(1, Math.round(+e.target.value || 1)); draw(); if (ed) await sb.from('boms').update({ qty_to_build:N }).eq('id', id); };
  q('#bmf').onsubmit = async e => { e.preventDefault(); const f = e.target;
    const o = { name:f.name.value.trim() || b.name, status:f.status.value, notes:f.notes.value.trim() || null }; if (f.deal_id) o.deal_id = f.deal_id.value ? +f.deal_id.value : null;
    const { error } = await sb.from('boms').update(o).eq('id', id); if (error) return toast(dbErr(error), true); toast('Kaydedildi'); S.stockLoaded = false; viewBom(id); };
  q('#blf') && (q('#blf').onsubmit = async e => { e.preventDefault(); const f = e.target, nm = f.nm.value.trim(); if (!nm) return toast('Parça adı girin', true);
    const it = S.items.find(i => i.name.toLocaleLowerCase('tr') === nm.toLocaleLowerCase('tr'));
    const { error } = await sb.from('bom_lines').insert({ bom_id:id, item_id:it ? it.id : null, item_name:it ? null : nm, qty_per:num0(f.qp.value) || 1, section:f.sec.value,
      unit_price:num0(f.pr.value), notes:f.nt.value.trim() || null, sort:L.length });
    if (error) return toast(dbErr(error), true); S.stockLoaded = false; toast(it ? 'Stoktaki parça eklendi' : 'Yeni kalem eklendi (stok takibi yok)'); viewBom(id); });
  if (q('#altpick')) q('#altpick').innerHTML = groups.map((g, gi) => `<label class="f">${esc(g)}<select name="alt${gi}">${L.filter(l => l.alt_group === g).map(l => `<option value="${l.id}">${esc(l.name)} (stok ${fmtQ(l.stock_qty)})</option>`).join('')}</select></label>`).join('');
  q('#bpf') && (q('#bpf').onsubmit = e => { e.preventDefault(); return busy(e, async () => { const f = e.target, n = Math.round(+f.n.value || 0); if (n < 1) return toast('Adet girin', true);
    const chosen = new Set(groups.map((g, gi) => +f['alt' + gi].value));
    const use = L.filter(l => l.item_id && (!l.alt_group || chosen.has(l.id)));
    if (!confirmTwice(f.querySelector('button'), `${use.length} kalem stoktan düşülecek — tekrar bas`)) return;
    const { data:k, error } = await sb.rpc('bom_consume', { p_bom:id, p_n:n, p_alts:[...chosen], p_note:f.note.value.trim() || null });
    if (error) { toast(dbErr(error) + ' — hiçbir kalem düşülmedi', true); return viewBom(id); }
    toast(`${k} kalem stoktan düşüldü`); S.stockLoaded = false; viewBom(id); }); });
  q('#bdel') && (q('#bdel').onclick = async () => { if (!confirmTwice(q('#bdel'), 'Emin misin? Tekrar bas')) return;
    const { error } = await sb.from('boms').delete().eq('id', id); if (error) return toast(dbErr(error), true); toast('Silindi'); S.stockLoaded = false; location.hash = '#/bom'; });
}
// ikinci tık/Enter istek sürerken yutulur; x: düğme ya da submit olayı
function busy(x, fn){ const b = x instanceof Event ? x.submitter || x.target.querySelector('button:not([type=button])') : x; if (b && b.disabled) return; if (b) b.disabled = true; const h = location.hash; return Promise.resolve().then(fn).finally(() => { if (b && location.hash === h) b.disabled = false; }); } // sayfa değiştiyse düğme zaten gidiyor; açma
// hata toast'ı yanında hatalı alan kırmızı işaretlenir ve odaklanır (input olayı işareti kaldırır)
const fErr = (el, msg) => { if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } toast(msg, true); };
function confirmTwice(btn, msg){ if (btn.dataset.ok) { delete btn.dataset.ok; clearTimeout(btn._ct); btn.textContent = btn.dataset.orig; return true; } btn.dataset.ok = 1; btn.dataset.orig = btn.textContent; btn.textContent = msg; btn._ct = setTimeout(() => { if (btn.isConnected) { delete btn.dataset.ok; btn.textContent = btn.dataset.orig; } }, 6000); return false; }
// sipariş seçici öğeleri: üretim panosundaki görünümle (no · müşteri · ürünler); önce Üretimde, Beklemede, Açık fırsatlar, en sonda Gönderilenler
const dealWhat = d => Object.entries(d.items || {}).map(([c, qn]) => `${fmtN(qn)}× ${prodName(c)}`).join(', ') || d.description || '';
const DEAL_G = { production:'Üretimde', waiting:'Beklemede', pipeline:'Açık fırsatlar', shipped:'Gönderilenler', lost:'Kaybedilenler', archived:'Arşiv' };
const dealPickItems = (links = []) => { let ns = 0; const R = Object.keys(DEAL_G);
  const out = S.deals.slice().sort((a, b) => (R.indexOf(a.status) - R.indexOf(b.status)) || (b.id - a.id))
    .map(d => ({ v:d.id, label:[refNo(d), custName(d), dealWhat(d)].filter(Boolean).join(' · '), group:DEAL_G[d.status] || 'Diğer', hide: ['lost', 'archived'].includes(d.status) || (d.status === 'shipped' && ++ns > 15) }));
  links.forEach(l => { if (!out.some(x => x.v === l.deal_id)) out.push({ v:l.deal_id, label:`${l.ref_no} · ${l.customer || ''}`, group:'Bağlı', hide:true }); });
  return out; };
// Ortak aramalı açılır liste (tedarikçi ve sipariş seçici): gizli input form değerini taşır.
// Öğeler { v, label, sub, group, hide }: hide = yalnız aramayla görünür; "Diğer" gibi özel seçenekler öğe olarak eklenir.
const cbxNorm = s => String(s ?? '').toLocaleLowerCase('tr');
function cbxHtml(name, items, cur, o = {}){
  const it = (items || []).find(x => String(x.v) === String(cur ?? ''));
  return `<div class="cbx" data-cbx="${esc(name)}"><input type="hidden" name="${esc(o.field || name)}" value="${esc(cur ?? '')}"><input type="text" class="cbx-in" role="combobox" aria-expanded="false" aria-autocomplete="list" autocomplete="off" placeholder="${esc(o.ph || 'Yazarak ara…')}" aria-label="${esc(o.label || name)}" value="${esc(it ? it.label : o.text || '')}"><ul class="cbx-list" role="listbox" hidden></ul></div>`;
}
// root içindeki (sonradan eklenenler dahil) .cbx[data-cbx=name] kutularını bağlar; onPick(kutu, öğe | null)
function cbxBind(root, name, getItems, onPick){
  const sel = `.cbx[data-cbx="${name}"]`, boxOf = el => el.closest(sel), hid = b => q('input[type=hidden]', b), inp = b => q('.cbx-in', b), ul = b => q('.cbx-list', b);
  // liste .tablewrap gibi taşan kaplarda kırpılmasın: ekrana göre sabit konumlanır, kaydırma / yeniden boyutlandırmada yerini alır
  const place = b => { const L = ul(b), r = inp(b).getBoundingClientRect(), below = innerHeight - r.bottom - 12, up = r.top - 12, top = below < 160 && up > below;
    Object.assign(L.style, { left:r.left + 'px', width:Math.max(r.width, 260) + 'px', maxHeight:Math.max(120, Math.min(280, top ? up : below)) + 'px', top: top ? 'auto' : r.bottom + 2 + 'px', bottom: top ? innerHeight - r.top + 2 + 'px' : 'auto' }); };
  const reposition = () => qa(sel).forEach(b => { if (!ul(b).hidden) place(b); }); addEventListener('scroll', reposition, true); addEventListener('resize', reposition);
  const close = b => { ul(b).hidden = true; inp(b).setAttribute('aria-expanded', 'false'); };
  const label = b => { const it = getItems().find(x => String(x.v) === String(hid(b).value)); return it ? it.label : ''; };
  const draw = b => { const t = cbxNorm(b.dataset.dirty ? inp(b).value.trim() : ''), L = ul(b); let last = null, n = 0, html = '';
    for (const x of getItems()) { if (x.hide && !t) continue; if (t && !cbxNorm([x.label, x.sub].join(' ')).includes(t)) continue; if (++n > 80) break;
      if (x.group && x.group !== last) { last = x.group; html += `<li class="cbx-grp" role="presentation">${esc(x.group)}</li>`; }
      html += `<li role="option" data-v="${esc(x.v)}" class="${String(x.v) === String(hid(b).value) ? 'sel' : ''}">${esc(x.label)}${x.sub ? `<span class="sub">${esc(x.sub)}</span>` : ''}</li>`; }
    L.innerHTML = html || '<li class="cbx-grp" role="presentation">Eşleşen yok</li>'; L.hidden = false; inp(b).setAttribute('aria-expanded', 'true'); place(b); };
  const pick = (b, v) => { const it = getItems().find(x => String(x.v) === String(v)) || null; hid(b).value = it ? it.v : ''; inp(b).value = it ? it.label : ''; delete b.dataset.dirty; close(b); onPick && onPick(b, it); };
  root.addEventListener('focusin', e => { const b = e.target.matches('.cbx-in') && boxOf(e.target); if (b) { delete b.dataset.dirty; draw(b); e.target.select(); } });
  root.addEventListener('input', e => { const b = e.target.matches('.cbx-in') && boxOf(e.target); if (b) { b.dataset.dirty = 1; draw(b); } });
  root.addEventListener('mousedown', e => { const li = e.target.closest('.cbx-list li[data-v]'), b = li && boxOf(li); if (b) { e.preventDefault(); pick(b, li.dataset.v); } });
  root.addEventListener('focusout', e => { const b = e.target.matches('.cbx-in') && boxOf(e.target); if (!b) return;
    if (!inp(b).value.trim()) { if (hid(b).value) { hid(b).value = ''; onPick && onPick(b, null); } } else inp(b).value = label(b);
    delete b.dataset.dirty; close(b); });
  root.addEventListener('keydown', e => { const b = e.target.matches('.cbx-in') && boxOf(e.target); if (!b) return; const L = ul(b), opts = qa('li[data-v]', L), cur = q('li.on', L);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (L.hidden) draw(b); const o2 = qa('li[data-v]', L), k = o2.indexOf(cur) + (e.key === 'ArrowDown' ? 1 : -1), nx = o2[(k + o2.length) % o2.length];
      if (cur) cur.classList.remove('on'); if (nx) { nx.classList.add('on'); nx.scrollIntoView({ block:'nearest' }); } }
    else if (e.key === 'Enter' && !L.hidden) { e.preventDefault(); const t = cur || (opts.length === 1 ? opts[0] : null); if (t) pick(b, t.dataset.v); }
    else if (e.key === 'Escape' && !L.hidden) { e.preventDefault(); close(b); } });
}

async function viewBomNew(a){
  if (!canStock()) return viewBomList();
  await loadStock();
  const from = /^k(\d+)$/.exec(a || '') ? +a.slice(1) : null;
  shell('bom-yeni', `<p><a href="#/bom">← BOM listesi</a></p><h1>Yeni proje BOM'u</h1>
  <p class="lede">Bir müşteri siparişi ya da iç proje için parça listesi. İsterseniz bir ürün BOM'unu kopyalayıp üzerinde değişiklik yapabilirsiniz.</p>
  <form id="nbf" class="fs" style="max-width:760px" novalidate>
    <label class="f">Ad<input type="text" name="name" required placeholder="ör. ODTÜ RÜZGEM Stewart, ACRPO-540 özel BBT"></label>
    <div class="row r2"><label class="f">Başlangıç<select name="from"><option value="">Boş liste</option>${S.boms.filter(b => b.kind !== 'pcb').map(b => `<option value="${b.id}" ${from === b.id ? 'selected' : ''}>${esc(b.name)} kopyası</option>`).join('')}</select></label>
    <label class="f">Kaç adet<input type="number" name="n" min="1" step="1" value="1"></label></div>
    <label class="f">Bağlı sipariş <span class="hint">isteğe bağlı</span><select name="deal_id"><option value="">—</option>${S.deals.filter(d => d.order_no).sort((x, y) => (y.order_no || '').localeCompare(x.order_no || '')).map(d => `<option value="${d.id}">${esc(d.order_no)} · ${esc(custName(d))}</option>`).join('')}</select></label>
    <label class="f">Not<textarea name="notes" rows="2"></textarea></label>
    <p><button class="btn primary">Oluştur</button></p></form>`);
  q('#nbf').onsubmit = async e => { e.preventDefault(); const f = e.target, name = f.name.value.trim(); if (!name) return toast('Ad girin', true);
    const src = f.from.value ? S.boms.find(b => b.id === +f.from.value) : null;
    const { data, error } = await sb.from('boms').insert({ kind:'project', name, deal_id:f.deal_id.value ? +f.deal_id.value : null, qty_to_build:Math.max(1, +f.n.value || 1),
      notes:f.notes.value.trim() || null, product_code:src ? src.product_code : null, meta:src ? { kopya:src.name } : {}, source:src ? 'Kopya: ' + src.name : 'Sitede oluşturuldu' }).select('id').single();
    if (error) return toast(dbErr(error), true);
    if (src) { const ls = (await sb.from('bom_lines').select('item_id,pcb_board_id,item_name,qty_per,unit_price,section,alt_group,notes,sort').eq('bom_id', src.id)).data || [];
      if (ls.length) { const r = await sb.from('bom_lines').insert(ls.map(l => ({ ...l, bom_id:data.id }))); if (r.error) toast(dbErr(r.error), true); } }
    toast('Proje BOM\'u oluşturuldu'); S.stockLoaded = false; location.hash = '#/bom/' + data.id; };
}

// ---------------------------------------------------------------- PCB KARTLARI + TAKİP
// kişi adlarını karşılaştırmak için (sunucudaki name_key ile aynı kural)
const nkey = t => { const k = String(t || '').toLocaleLowerCase('tr').replace(/[ıi̇]/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[^a-z0-9]/g, ''); return k || null; };
const PCB_PLACES = ['Stok', 'Stok (Q.C)', 'Stok (Arıza)', 'Stok (Test edilecek)', 'Ürün', 'Hurda'];
let PCB_KNOWN = []; // takip kayıtlarında geçen adlar (yazım farkları birleşik)
const PCB_REASONS = ['Urun', 'Test', 'Arıza', 'Kalıcı Referans', 'Lehimlendi', 'Ureticiden Teslim Alindi', 'Stok', 'Hurda'];
// kişi seçimi: ekip listesi + sabit yerler; listede yoksa "Diğer…" ile elle
function pcbWho(name, val){
  const ppl = (supPeople || []).map(p => p.name).filter(Boolean).sort((a, b) => a.localeCompare(b, 'tr'));
  const keys = new Set([...ppl, ...PCB_PLACES].map(nkey)), old = PCB_KNOWN.filter(n => !keys.has(nkey(n)));
  const all = [...ppl, ...PCB_PLACES, ...old], hit = val ? all.find(n => nkey(n) === nkey(val)) : null, other = val && !hit;
  return `<span class="whosel"><select data-who="${name}"><option value="">—</option><optgroup label="Kişiler">${ppl.map(n => `<option ${hit === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>
    <optgroup label="Yer">${PCB_PLACES.map(n => `<option ${hit === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>${old.length ? `<optgroup label="Daha önce yazılan (hesabı yok)">${old.map(n => `<option ${hit === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>` : ''}<option value="__d" ${other ? 'selected' : ''}>Diğer… (listede yok, elle yaz)</option></select>
    <input type="text" name="${name}" value="${esc(other ? val : (hit || ''))}" ${other ? '' : 'hidden'} placeholder="Ad Soyad" aria-label="Elle ad"></span>`;
}
function pcbForm(id, l){
  const me = l.id ? null : S.profile.full_name;
  return `<form id="${id}" class="fs plain" novalidate><div class="row r4"><label class="f">PCB<input type="text" name="pcb" list="pcbnames" value="${esc(l.pcb || '')}"></label><label class="f">Versiyon<input type="text" name="version" value="${esc(l.version || '')}"></label><label class="f">Tarih<input type="date" name="at" value="${esc(l.at ? String(l.at).slice(0, 10) : today())}"></label><label class="f">Sebep<input type="text" name="reason" list="reasons" value="${esc(l.reason || '')}"></label></div>
    <div class="row r2"><label class="f">Teslim eden${pcbWho('given_by', l.id ? l.given_by : me)}</label><label class="f">Teslim alan${pcbWho('received_by', l.received_by)}</label></div>
    <div class="row r4"><label class="f" style="grid-column:span 2">Not<input type="text" name="note" value="${esc(l.note || '')}"></label><label class="f">Sıcaklık °C <span class="hint">üretim ortamı</span><input type="number" step="0.1" name="temp_c" value="${l.temp_c ?? ''}"></label><label class="f">Nem %RH<input type="number" step="0.1" min="0" max="100" name="rh_pct" value="${l.rh_pct ?? ''}"></label></div>
    <p class="btnrow"><button class="btn primary">Kaydet</button>${l.id ? `<button type="button" class="btn danger" data-del>Sil</button>` : ''}</p></form>
    <datalist id="pcbnames">${[...new Set(S.pcbs.map(p => p.pcb))].map(n => `<option value="${esc(n)}">`).join('')}</datalist><datalist id="reasons">${PCB_REASONS.map(n => `<option value="${n}">`).join('')}</datalist>`;
}
function bindPcbForm(f, onSave, onDel){
  if (!f) return;
  f.querySelectorAll('select[data-who]').forEach(sel => { const inp = sel.nextElementSibling;
    sel.onchange = () => { if (sel.value === '__d') { inp.hidden = false; inp.value = ''; inp.focus(); } else { inp.hidden = true; inp.value = sel.value; } }; });
  const del = f.querySelector('[data-del]'); if (del) { if (onDel) del.onclick = () => onDel(del); else del.remove(); }
  f.onsubmit = e => { e.preventDefault(); const g = n => f[n].value.trim() || null; if (!g('pcb')) return toast('PCB girin', true);
    const tc = num0(g('temp_c')), rh = num0(g('rh_pct'));
    if ((tc != null && !(tc >= -20 && tc <= 80)) || (rh != null && !(rh >= 0 && rh <= 100))) return toast('Sıcaklık −20…80 °C, nem 0…100 %RH aralığında olmalı', true);
    onSave({ pcb:g('pcb'), version:g('version'), at:g('at'), reason:g('reason'), given_by:g('given_by'), received_by:g('received_by'), note:g('note'), temp_c:tc, rh_pct:rh }, f); };
}
async function viewPcb(tab){
  await loadStock(true);
  const t = tab || 'kart', ed = canStock();
  let log = [];
  let vers = [];
  if (t === 'versiyon') vers = (await sb.from('pcb_versions').select('*').order('id')).data || [];
  if (t === 'takip') { log = (await fetchAll(() => sb.from('pcb_log').select('*').order('at', { ascending:false, nullsFirst:false }).order('id', { ascending:false }))).data || []; await people(); }
  // kayıtlardaki kişi / yer adları (yazım farkları birleşik: "MertKaya" = "Mert Kaya")
  const logPeople = (() => { const m = new Map(); log.forEach(l => [l.given_by, l.received_by].forEach(n => { const k = nkey(n); if (!k) return; const o = m.get(k) || [k, n, 0]; o[2]++; if (/\s/.test(n) && !/\s/.test(o[1])) o[1] = n; m.set(k, o); }));
    return [...m.values()].sort((a, b) => a[1].localeCompare(b[1], 'tr')); })();
  PCB_KNOWN = logPeople.map(n => n[1]);
  const P = S.pcbs, F = [['filled', 'Dolu'], ['working', 'Çalışan'], ['faulty', 'Arızalı'], ['empty', 'Boş'], ['need', 'İhtiyaç'], ['urgent_need', 'Acil ihtiyaç'], ['cost_usd', 'Maliyet $']];
  const FS = [['working', 'Q.C geçti'], ['faulty', 'Arızalı'], ['testing', 'Test edilecek'], ['in_apps', 'Uygulamada'], ['empty', 'Boş / lehimsiz'], ['scrap', 'Hurda'], ['shipped', 'Gönderilen'], ['cost_usd', 'Maliyet $']];
  const cell = (p, k) => ed ? `<input type="number" step="any" class="pcin" data-k="${k}" value="${p[k] ?? ''}" aria-label="${k}">` : fmtQ(p[k]);
  shell('pcb', `<div class="pagehead"><div><h1>PCB kartları</h1><p class="lede">Kart stokları (versiyona göre) ve hangi kartın kime / hangi siparişe verildiğinin kaydı.</p></div></div>
  <div class="seg" style="margin-bottom:14px"><a class="segl ${t === 'kart' ? 'on' : ''}" href="#/pcb">Kart stokları</a><a class="segl ${t === 'takip' ? 'on' : ''}" href="#/pcb/takip">Takip kayıtları</a><a class="segl ${t === 'versiyon' ? 'on' : ''}" href="#/pcb/versiyon">Versiyonlar</a></div>
  ${t === 'versiyon' ? `<p class="note" style="margin-top:0">Bilgi amaçlı: hangi kart versiyonu ne için yapıldı, ne zaman kullanıldı, kim tasarladı. Her kartın en güncel sürümü üstte; eski sürümler için satıra tıklayın.</p>${vers.length ? `<div class="toolbar"><input type="search" id="pvq" placeholder="Ara: kart, açıklama, tasarımcı…"><select id="pvu" aria-label="Kullanım"><option value="">Kullanım: hepsi</option>${[...new Set(vers.map(v => v.usage).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr')).map(u => `<option>${esc(u)}</option>`).join('')}</select><button type="button" class="btn" id="pvall">Tüm sürümleri aç</button></div><div class="tablewrap" id="pvt"></div>` : '<div class="empty">Kayıt yok.</div>'}`
  : t === 'kart' ? `<div class="tablewrap"><table><thead><tr><th class="nosort">PCB</th><th class="nosort">Versiyon</th>${F.map(f => `<th class="nosort num">${f[1]}</th>`).join('')}</tr></thead><tbody>
    ${P.filter(p => p.grp !== 'smd').map(p => `<tr data-pid="${p.id}"><td><b style="font-weight:600">${esc(p.pcb)}</b></td><td class="mono">${esc(p.version)}</td>${F.map(f => `<td class="num ${f[0] === 'faulty' && p.faulty > 0 ? 'late-txt' : ''}">${cell(p, f[0])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <h2 class="mt">SMD kartları</h2><div class="tablewrap"><table><thead><tr><th class="nosort">Kart</th>${FS.map(f => `<th class="nosort num">${f[1]}</th>`).join('')}</tr></thead><tbody>
    ${P.filter(p => p.grp === 'smd').map(p => `<tr data-pid="${p.id}"><td><b style="font-weight:600">${esc(p.version)}</b></td>${FS.map(f => `<td class="num">${cell(p, f[0])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${ed ? `<section class="panel mt"><h2>Yeni kart / versiyon</h2><form id="pnf" class="fs plain" novalidate><div class="row r4"><label class="f">PCB adı<input type="text" name="pcb" list="pcbnames"></label><label class="f">Versiyon<input type="text" name="version"></label><label class="f">Grup${stkSel('grp', { ana:'Ana kartlar', smd:'SMD' }, 'ana')}</label><div class="f" style="justify-content:flex-end"><button class="btn primary">Ekle</button></div></div></form><datalist id="pcbnames">${[...new Set(P.map(p => p.pcb))].map(n => `<option value="${esc(n)}">`).join('')}</datalist></section>` : ''}`
  : `${ed ? `<section class="panel"><h2>Yeni kayıt</h2>${pcbForm('lnf', {})}</section>` : ''}
    <div class="toolbar mt" style="flex-wrap:wrap"><label class="f" style="min-width:180px">Kişi<select id="lfp"><option value="">Herkes</option>${logPeople.map(n => `<option value="${esc(n[0])}">${esc(n[1])} (${n[2]})</option>`).join('')}</select></label>
      <label class="f" style="min-width:150px">Kart<select id="lfk"><option value="">Tüm kartlar</option>${[...new Set(log.map(l => l.pcb).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'tr')).map(n => `<option>${esc(n)}</option>`).join('')}</select></label>
      <label class="f" style="min-width:140px">Sebep<select id="lfr"><option value="">Tümü</option>${[...new Set(log.map(l => l.reason).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'tr')).map(n => `<option>${esc(n)}</option>`).join('')}</select></label>
      <label class="f" style="flex:1;min-width:180px">Ara<input type="search" id="lq" placeholder="Sipariş, not, versiyon…"></label></div>
    <div class="tablewrap mt" id="ltbl"></div>`}`);
  if (t === 'versiyon') { if (!vers.length) return;
    // en güncel = en yüksek sürüm numarası (doğal sıralama: V1.10 > V1.9); kart içinde sürümler yeniden eskiye
    const vcmp = (a, b) => String(b.version || '').localeCompare(String(a.version || ''), 'tr', { numeric:true }), G = new Map(), open = new Set(); let all = false;
    vers.forEach(v => { const k = v.pcb || ''; if (!G.has(k)) G.set(k, []); G.get(k).push(v); }); G.forEach(l => l.sort(vcmp));
    const row = (v, first, n, k) => `<tr ${first && n > 1 ? `class="grphead" tabindex="0" role="button" data-g="${esc(k)}"` : 'style="cursor:default"'}><td>${first ? `${n > 1 ? `<span class="gcaret">${open.has(k) || all ? '▾' : '▸'}</span> ` : ''}<b style="font-weight:600">${esc(v.pcb || '')}</b>${n > 1 ? ` <span class="sub">${n} sürüm</span>` : ''}` : ''}</td><td class="mono">${esc(v.version || '')}</td><td class="sub" style="max-width:520px">${esc(v.description || '')}</td><td>${esc(v.usage || '')}</td><td style="white-space:nowrap">${esc(v.started || '—')} → ${esc(v.ended || '—')}</td><td>${esc(v.designer || '')}</td></tr>`;
    const draw = () => { const ql = q('#pvq').value.trim().toLocaleLowerCase('tr'), u = q('#pvu').value;
      const hit = v => (!u || v.usage === u) && (!ql || [v.pcb, v.version, v.description, v.designer, v.usage].join(' ').toLocaleLowerCase('tr').includes(ql));
      q('#pvt').innerHTML = `<table><thead><tr><th class="nosort">PCB</th><th class="nosort">Versiyon</th><th class="nosort">Açıklama</th><th class="nosort">Kullanım</th><th class="nosort">Başlangıç → bitiş</th><th class="nosort">Tasarımcı</th></tr></thead><tbody>${[...G.entries()].map(([k, l]) => { const L = l.filter(hit); if (!L.length) return '';
        return (open.has(k) || all || ql || u ? L : L.slice(0, 1)).map((v, i) => row(v, i === 0, L.length, k)).join(''); }).join('') || '<tr><td colspan="6" class="sub">Sonuç yok.</td></tr>'}</tbody></table>`;
      qa('#pvt tr.grphead').forEach(r => { const go = () => { const k = r.dataset.g; open.has(k) ? open.delete(k) : open.add(k); draw(); }; r.onclick = go; r.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }; }); };
    q('#pvq').oninput = draw; q('#pvu').onchange = draw; q('#pvall').onclick = e => { all = !all; e.target.textContent = all ? 'Yalnız güncel sürümler' : 'Tüm sürümleri aç'; draw(); };
    return draw(); }
  if (t === 'kart') {
    qa('.pcin').forEach(inp => inp.onchange = async () => { const pid = +inp.closest('tr').dataset.pid;
      const { error } = await sb.from('pcb_boards').update({ [inp.dataset.k]:num0(inp.value) }).eq('id', pid); if (error) return toast(dbErr(error), true); toast('Kaydedildi'); });
    q('#pnf') && (q('#pnf').onsubmit = async e => { e.preventDefault(); const f = e.target; if (!f.pcb.value.trim() || !f.version.value.trim()) return toast('PCB adı ve versiyon girin', true);
      const { error } = await sb.from('pcb_boards').insert({ pcb:f.pcb.value.trim(), version:f.version.value.trim(), grp:f.grp.value }); if (error) return toast(dbErr(error), true); toast('Eklendi'); viewPcb(); });
  } else {
    const mine = l => ed || l.created_by === S.profile.id || [l.given_by, l.received_by].some(n => nkey(n) && nkey(n) === nkey(S.profile.full_name));
    const F = { p:'', k:'', r:'', q:'' };
    const draw = () => { const r = log.filter(l => (!F.p || nkey(l.given_by) === F.p || nkey(l.received_by) === F.p) && (!F.k || l.pcb === F.k) && (!F.r || l.reason === F.r)
        && (!F.q || [l.no, l.pcb, l.version, l.reason, l.given_by, l.received_by, l.note].join(' ').toLocaleLowerCase('tr').includes(F.q)));
      q('#ltbl').innerHTML = r.length ? `<table><thead><tr><th class="nosort">No</th><th class="nosort">Tarih</th><th class="nosort">PCB</th><th class="nosort">Sebep</th><th class="nosort">Teslim eden → alan</th><th class="nosort">Not</th><th class="nosort"></th></tr></thead><tbody>${r.slice(0, 500).map(l => `<tr data-l="${l.id}" style="cursor:default"><td class="mono">${esc(l.no || '')}</td><td style="white-space:nowrap">${fmtD(l.at)}</td><td>${esc(l.pcb || '')} <span class="sub mono">${esc(l.version || '')}</span></td><td>${esc(l.reason || '')}</td><td>${esc(l.given_by || '—')} → ${esc(l.received_by || '—')}</td><td class="sub">${esc(l.note || '')}${l.temp_c != null || l.rh_pct != null ? `<div>${[l.temp_c != null && fmtQ(l.temp_c) + ' °C', l.rh_pct != null && '%' + fmtQ(l.rh_pct) + ' RH'].filter(Boolean).join(' · ')}</div>` : ''}${l.updated_at ? `<div>düzeltildi ${fmtDT(l.updated_at)}</div>` : ''}</td><td>${mine(l) ? `<button type="button" class="linkbtn led">düzenle</button>` : ''}${/ar[ıi]za|hurda/i.test(l.reason || '') ? ' ' + ncrBtn('pcb_log', l.id) : ''}</td></tr>`).join('')}</tbody><tfoot><tr class="tfoot"><td colspan="7">${r.length} kayıt${r.length > 500 ? ' (ilk 500)' : ''}</td></tr></tfoot></table>` : '<div class="empty">Kayıt yok.</div>';
      qa('#ltbl .led').forEach(b => b.onclick = () => { const tr = b.closest('tr'), l = log.find(x => x.id === +tr.dataset.l);
        if (tr.nextElementSibling && tr.nextElementSibling.classList.contains('ledrow')) return tr.nextElementSibling.remove();
        const er = document.createElement('tr'); er.className = 'ledrow'; er.innerHTML = `<td colspan="7">${pcbForm('lef' + l.id, l)}</td>`; tr.after(er);
        bindPcbForm(q('#lef' + l.id), async (o, f) => { const { data, error } = await sb.from('pcb_log').update(o).eq('id', l.id).select('id');
            if (error) return toast(dbErr(error), true); if (!data || !data.length) return toast('Bu kaydı düzenleme yetkin yok', true); toast('Kaydedildi'); viewPcb('takip'); },
          (ed || l.created_by === S.profile.id) ? async btn => { if (!confirmTwice(btn, 'emin misin? tekrar bas')) return;
            const { error } = await sb.from('pcb_log').delete().eq('id', l.id); if (error) return toast(dbErr(error), true); toast('Kayıt silindi'); viewPcb('takip'); } : null); }); };
    draw();
    q('#lfp').onchange = e => { F.p = e.target.value; draw(); }; q('#lfk').onchange = e => { F.k = e.target.value; draw(); }; q('#lfr').onchange = e => { F.r = e.target.value; draw(); };
    q('#lq').oninput = e => { F.q = e.target.value.trim().toLocaleLowerCase('tr'); draw(); };
    q('#lnf') && bindPcbForm(q('#lnf'), async o => { const { error } = await sb.from('pcb_log').insert(o); if (error) return toast(dbErr(error), true); toast('Kaydedildi'); viewPcb('takip'); });
  }
}

// ---------------------------------------------------------------- MOTOR TESTLERİ
async function viewMotorTests(){
  const R = (await sb.from('motor_tests').select('*').order('id', { ascending:false })).data || [], ed = canStock();
  const res = r => { const t = (r.result || '').toUpperCase(); return t.startsWith('GE') ? 'ok-txt' : t.startsWith('UYA') ? 'amber-txt' : t.startsWith('HATA') ? 'late-txt' : ''; };
  shell('motor-test', `<div class="pagehead"><div><h1>Motor testleri</h1><p class="lede">Aktüatör test sonuçları. Hata kodu: 0 sorunsuz · 1 kullanılabilir · 2 kullanılamaz.</p></div></div>
  <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">${[['GEÇTİ', 'Geçti', ''], ['UYARI', 'Uyarı', ''], ['HATA', 'Hata', 'alert']].map(([k, l, c]) => { const n = R.filter(r => (r.result || '').toUpperCase().startsWith(k.slice(0, 3))).length; return `<div class="kpi ${n && c ? c : ''}"><div class="v">${n}</div><div class="l">${l}</div></div>`; }).join('')}</div>
  ${ed ? `<section class="panel"><h2>Yeni test</h2><form id="mtf" class="fs plain" novalidate><div class="row r4"><label class="f">Barkod no<input type="text" name="barcode"></label><label class="f">Sipariş no<input type="text" name="order_ref"></label><label class="f">Motor tipi<input type="text" name="motor_type" value="BDC"></label><label class="f">Boy / kuvvet<input type="text" name="sf" placeholder='8" 150 lb'></label></div>
    <div class="row r4"><label class="f">Kapalı pot<input type="number" name="pot_closed"></label><label class="f">Açık pot<input type="number" name="pot_open"></label><label class="f">Hız ileri<input type="number" step="any" name="speed_out"></label><label class="f">Hız geri<input type="number" step="any" name="speed_in"></label></div>
    <div class="row r4"><label class="f">Sonuç${stkSel('result', { 'GEÇTİ':'Geçti', 'UYARI':'Uyarı', 'HATA':'Hata' }, 'GEÇTİ')}</label><label class="f">Hata kodu${stkSel('error_code', { 0:'0 · sorunsuz', 1:'1 · kullanılabilir', 2:'2 · kullanılamaz' }, '0')}</label><label class="f" style="grid-column:span 2">Not<input type="text" name="note"></label></div><p><button class="btn primary">Kaydet</button></p></form></section>` : ''}
  <div class="tablewrap mt"><table><thead><tr><th class="nosort">Barkod</th><th class="nosort">Sipariş</th><th class="nosort">Motor</th><th class="nosort num">Pot (kapalı → açık)</th><th class="nosort num">Hız ileri / geri</th><th class="nosort">Sonuç</th><th class="nosort">Not</th></tr></thead><tbody>
  ${R.map(r => `<tr><td class="mono">${esc(r.barcode || '')}</td><td>${esc(r.order_ref || '—')}</td><td>${esc([r.motor_type, r.stroke, r.force].filter(Boolean).join(' · '))}</td><td class="num">${fmtQ(r.pot_closed)} → ${fmtQ(r.pot_open)}${r.pot_diff != null ? ` <span class="sub">(${fmtQ(r.pot_diff)})</span>` : ''}</td><td class="num">${fmtQ(r.speed_out)} / ${fmtQ(r.speed_in)}</td><td><b class="${res(r)}">${esc(r.result || '—')}</b>${r.error_code != null ? ` <span class="sub">kod ${fmtQ(r.error_code)}</span>` : ''}</td><td class="sub">${esc(r.note || '')}${(r.result || '').toUpperCase().startsWith('GE') ? '' : ` ${ncrBtn('motor_test', r.id)}`}</td></tr>`).join('')}</tbody></table></div>`);
  q('#mtf') && (q('#mtf').onsubmit = async e => { e.preventDefault(); const f = e.target, g = n => f[n].value.trim() || null;
    const [stroke, ...force] = (g('sf') || '').split(' ');
    const o = { barcode:g('barcode'), order_ref:g('order_ref'), motor_type:g('motor_type'), stroke:stroke || null, force:force.join(' ') || null, pot_closed:num0(g('pot_closed')), pot_open:num0(g('pot_open')),
      speed_out:num0(g('speed_out')), speed_in:num0(g('speed_in')), result:f.result.value, error_code:+f.error_code.value, note:g('note'), tested_at:today() };
    if (o.pot_closed != null && o.pot_open != null) o.pot_diff = o.pot_open - o.pot_closed;
    const { error } = await sb.from('motor_tests').insert(o); if (error) return toast(dbErr(error), true); toast('Kaydedildi'); viewMotorTests(); });
}

// ---------------------------------------------------------------- ALIMLAR
// Alım talepleri tedarikçiye göre gruplama (saf): kayıtlı tedarikçi > serbest metin (normalleştirilmiş) > belirtilmemiş (hep sonda)
const PUR_GRP_KEY = 'alim_grupla', purCollapsed = new Set();
function purGroup(rows, supName, isOpen){
  const m = new Map();
  for (const p of rows){
    const t = (p.supplier_text || '').trim(), key = p.supplier_id ? 's' + p.supplier_id : t ? 't' + t.toLocaleLowerCase('tr').replace(/\s+/g, ' ') : 'none';
    if (!m.has(key)) m.set(key, { key, name: p.supplier_id ? (supName(p.supplier_id) || t || 'Tedarikçi #' + p.supplier_id) : t || 'Tedarikçi belirtilmemiş', sid: p.supplier_id || null, rows: [], urgent: false, open: false });
    const g = m.get(key), o = isOpen(p); g.rows.push(p); g.open = g.open || o; g.urgent = g.urgent || (o && p.urgency === 'acil');
  }
  const rank = g => g.urgent ? 0 : g.open ? 1 : 2;
  return [...m.values()].sort((a, b) => (a.key === 'none') - (b.key === 'none') || rank(a) - rank(b) || a.name.localeCompare(b.name, 'tr'));
}
const PUR_GRP = { '':'Gruplama yok', tedarikci:'Tedarikçiye göre', siparis:'Bağlı siparişe göre', aciliyet:'Aciliyete göre' };
// Bağlı siparişe göre: her sipariş bir grup (çok siparişe bağlı talep her grubunda), sonra Genel kullanım, en sonda bağsızlar. Aciliyet: Acil / Acil değil.
function purGroups(mode, rows, PD){
  if (mode === 'tedarikci') return purGroup(rows, supName, p => PUR_WAIT.includes(p.status));
  if (mode === 'aciliyet') return [['acil', 'Acil'], ['normal', 'Acil değil']].map(([key, name]) => ({ key, name, rows: rows.filter(p => (p.urgency === 'acil') === (key === 'acil')) })).filter(g => g.rows.length);
  const m = new Map(), gen = [], none = [];
  for (const p of rows){ const ls = PD[p.id] || [];
    ls.forEach(l => { if (!m.has(l.deal_id)) m.set(l.deal_id, { key:'d' + l.deal_id, name:`${l.ref_no} · ${l.customer || ''}`, status:l.status, ref:l.ref_no || '', rows:[] }); m.get(l.deal_id).rows.push(p); });
    if (p.general_use) gen.push(p); else if (!ls.length) none.push(p); }
  return [...[...m.values()].sort((a, b) => b.ref.localeCompare(a.ref, 'tr')), ...(gen.length ? [{ key:'gen', name:'Genel kullanım', rows:gen }] : []), ...(none.length ? [{ key:'none', name:'Siparişe bağlı değil', rows:none }] : [])];
}
const purState = { tab:'open', q:'', unit:'', year:'', who:'', bom:'', urg:'', pkg:'', deal:'', st:'' };
// durum listeden de seç → Kaydet ile değişir (ayrıntı sayfasındaki kuralın aynısı); teslim alma ve red yalnız talebin içinde
function purStatusBind(sels, pOf, draw){
  sels.forEach(sel => { const pr = pOf(+sel.closest('[data-pid]').dataset.pid), box = sel.nextElementSibling; box.onclick = e => e.stopPropagation();
      sel.onchange = () => { const ns = sel.value; if (ns === pr.status) { box.hidden = true; return; } const eta = ns === 'siparis_verildi';
        box.hidden = false; box.innerHTML = `${eta ? `<label class="f">Tahmini termin<input type="date" min="${today()}" value="${esc(pr.expected_at || '')}"></label>` : ''}<button type="button" class="btn sm primary">Kaydet</button> <button type="button" class="btn sm">Vazgeç</button>`;
        const [ok, no] = box.querySelectorAll('button'), inp = box.querySelector('input'); no.onclick = () => { sel.value = pr.status; box.hidden = true; };
        ok.onclick = async () => { const up = { status:ns }; if (eta) { if (!inp.value) { inp.focus(); return toast('Tahmini termin girin', true); } up.expected_at = inp.value; }
          ok.disabled = true; const { data, error } = await sb.from('purchases').update(up).eq('id', pr.id).select('*');
          if (error || !data || !data.length) { ok.disabled = false; return toast(error ? dbErr(error) : 'Bu talebi değiştirme yetkin yok', true); }
          Object.assign(pr, up); toast('Durum kaydedildi: ' + PUR_ST[ns]); S.stockLoaded = false; loadPurCount(); draw(); }; }; });
}
async function viewPurchases(){
  if (yOn('alimlar') && !yQuery()) return yPur();
  await loadStock();
  const { data, error } = await fetchAll(() => sb.from('purchases').select('*').order('requested_at', { ascending:false, nullsFirst:false }).order('id', { ascending:false }));
  const P = error ? [] : data, s = purState, Y = new Date().getFullYear(), mon = today().slice(0, 7);
  const { data: pf } = await fetchAll(() => sb.from('purchase_files').select('purchase_id').not('purchase_id', 'is', null));
  const hasF = new Set((pf || []).map(x => x.purchase_id));
  // bağlı siparişler RPC'den: yalnız-Muhasebe siparişleri okuyamaz
  const { data: pl } = await fetchAll(() => sb.rpc('purchase_deal_info')), PD = {};
  (pl || []).forEach(l => (PD[l.purchase_id] = PD[l.purchase_id] || []).push(l));
  const dealOpts = [...new Map((pl || []).map(l => [l.deal_id, l])).values()].sort((a, b) => (b.ref_no || '').localeCompare(a.ref_no || ''));
  if (s.deal && !dealOpts.some(l => String(l.deal_id) === s.deal)) s.deal = ''; // bağı kalmamış sipariş süzgeci gizli kalmasın
  { const qp = new URLSearchParams(location.hash.split('?')[1] || ''); if (qp.get('plan')) { s.pkg = 'plan:' + qp.get('plan'); s.tab = 'all'; } if (qp.get('siparis')) { s.deal = qp.get('siparis'); s.tab = 'all'; } }
  const pkgOpts = [...new Map(P.filter(p => p.plan_id).map(p => [`${p.plan_id}|${p.package || ''}`, p])).values()].sort((a, b) => b.plan_id - a.plan_id || (a.package || '').localeCompare(b.package || '', 'tr'));
  const planIds = [...new Set(pkgOpts.map(p => p.plan_id))];
  const gv = (S.prefs || {})[PUR_GRP_KEY]; let grp = gv === false ? '' : gv === true || gv == null ? 'tedarikci' : gv; // eski true/false tercihi
  const open = P.filter(p => PUR_WAIT.includes(p.status) && p.kind === 'alim');
  const years = [...new Set(P.map(p => (p.requested_at || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const tabs = { open:'Açık talepler', yolda:'Yolda', kontrol:'Kontrol listesi', alindi:'Teslim alınanlar', reddedildi:'Reddedilen', arsiv:'Eski / kapanmış', all:'Tümü' };
  // Yolda: siparişi verilmiş (ödenmiş) ama elimize ulaşmamış; Açık talepler'de değil, ayrı tabloda
  const tabOf = p => p.kind === 'kontrol' ? 'kontrol' : p.status === 'siparis_verildi' ? 'yolda' : PUR_WAIT.includes(p.status) ? 'open' : p.status;
  const inTab = (p, t) => tabOf(p) === t;
  const yol = P.filter(p => inTab(p, 'yolda')), yolLate = yol.filter(p => p.expected_at && p.expected_at < today());
  shell('alimlar', `<div class="pagehead"><div><h1>Alımlar</h1><p class="lede">Atölye ihtiyaç ve alım talepleri. Herkes talep açabilir; durumu Satın alma, Depo / Stok, Üretim, Sipariş ve Yönetici günceller. "Alındı" yapılan ve bir parçaya bağlı talep stoğa otomatik girer.</p></div>
    <a class="btn primary" href="#/alim-yeni">Yeni talep</a></div>
  ${P.length ? '' : `<div class="banner">Henüz alım kaydı yok.${can('admin') ? ' <a href="#/stok-aktar">Excel\'den hazırlanan veriyi içe aktar</a>' : ''}</div>`}
  <div class="kpis" style="grid-template-columns:repeat(6,minmax(0,1fr))">
    <div class="kpi ${open.filter(p => p.urgency === 'acil').length ? 'alert' : ''}"><div class="v">${open.length}</div><div class="l">Açık talep</div><div class="d">${open.filter(p => p.urgency === 'acil').length} acil · ${sumPur(open)}</div></div>
    <div class="kpi ${open.some(p => p.urgency === 'acil') ? 'alert' : ''}"><div class="v">${open.filter(p => p.urgency === 'acil').length}</div><div class="l">Acil açık talepler</div><div class="d">${sumPur(open.filter(p => p.urgency === 'acil'))}</div></div>
    <div class="kpi ${yolLate.length ? 'alert' : ''}"><div class="v">${yol.length}</div><div class="l">Yolda</div><div class="d">${yolLate.length ? `<span class="late-txt">${yolLate.length} termini geçti</span>` : 'termini geçen yok'} · ${sumPur(yol)}</div></div>
    <div class="kpi"><div class="v">${P.filter(p => p.status === 'proforma').length}</div><div class="l">Proforma bekleyen</div><div class="d">${P.filter(p => p.status === 'eft_bekliyor').length} EFT bekliyor</div></div>
    <div class="kpi"><div class="v">${sumPur(P.filter(p => p.status === 'alindi' && (p.purchased_at || p.requested_at || '').slice(0, 7) === mon))}</div><div class="l">Bu ay alınan</div><div class="d">KDV dahil</div></div>
    <div class="kpi"><div class="v">${sumPur(P.filter(p => p.status === 'alindi' && (p.requested_at || '').startsWith(String(Y))))}</div><div class="l">${Y} toplam alım</div><div class="d">${P.filter(p => p.status === 'alindi' && (p.requested_at || '').startsWith(String(Y))).length} kalem</div></div></div>
  <div class="toolbar"><div class="seg" id="ptab">${Object.entries(tabs).map(([k, v]) => `<button data-t="${k}" class="${s.tab === k ? 'on' : ''}">${v} <span class="sub">${k === 'all' ? P.length : P.filter(p => inTab(p, k)).length}</span></button>`).join('')}</div></div>
  <div class="toolbar"><input type="search" id="pq" placeholder="Ara: ürün, proje, tedarikçi, not…" value="${esc(s.q)}">
    <select id="punit" class="noopen" ${s.tab === 'open' ? 'hidden' : ''}><option value="">Tüm birimler</option>${PUR_UNIT.map(u => `<option ${s.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select>
    <select id="pyear" class="noopen" ${s.tab === 'open' ? 'hidden' : ''}><option value="">Tüm yıllar</option>${years.map(y => `<option ${s.year === y ? 'selected' : ''}>${y}</option>`).join('')}</select>
    <select id="pst" aria-label="Durum"></select>
    <select id="pwho" aria-label="Talep eden"></select>
    <select id="pbom" class="noopen" ${s.tab === 'open' ? 'hidden' : ''}><option value="">Tüm ürün / projeler</option>${bomOpts(+s.bom)}</select>
    ${pkgOpts.length ? `<select id="ppkg" aria-label="Alım paketi"><option value="">Tüm paketler</option>${planIds.map(pid => `<option value="plan:${pid}" ${s.pkg === 'plan:' + pid ? 'selected' : ''}>Plan #${pid} (tümü)</option>${pkgOpts.filter(p => p.plan_id === pid).map(p => `<option value="${pid}|${esc(p.package || '')}" ${s.pkg === pid + '|' + (p.package || '') ? 'selected' : ''}>&nbsp;&nbsp;${esc(p.package || '—')}</option>`).join('')}`).join('')}</select>` : ''}
    ${dealOpts.length ? `<select id="pdeal" aria-label="Bağlı sipariş"><option value="">Tüm siparişler</option>${dealOpts.map(l => `<option value="${l.deal_id}" ${s.deal === String(l.deal_id) ? 'selected' : ''}>${esc(l.ref_no)} · ${esc(l.customer || '')}</option>`).join('')}</select>` : ''}
    <div class="seg" id="purg">${[['', 'Hepsi'], ['acil', 'Acil'], ['normal', 'Acil değil']].map(([k, v]) => `<button data-u="${k}" class="${s.urg === k ? 'on' : ''}">${v}</button>`).join('')}</div>
    <select id="pgrp" aria-label="Gruplama">${Object.entries(PUR_GRP).map(([k, l]) => `<option value="${k}" ${grp === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  <div class="tablewrap" id="ptbl"></div>`);
  const draw = () => {
    const ql = s.q.trim().toLocaleLowerCase('tr');
    const pkgOk = p => !s.pkg || (s.pkg.startsWith('plan:') ? p.plan_id === +s.pkg.slice(5) : `${p.plan_id}|${p.package || ''}` === s.pkg);
    const op = s.tab === 'open'; // Açık talepler'de yıl / birim / ürün süzgeci yok (kullanıcı kararı)
    // durum süzgeci sekmeye göre: Açık talepler'de sipariş öncesi aşamalar, Teslim alınanlar'da giriş kontrolü sonucu, Tümü'nde hepsi; diğer sekmelerde yok
    const so = s.tab === 'open' ? PUR_WAIT.map(k => [k, PUR_ST[k]]) : s.tab === 'alindi' ? [...Object.entries(INS_ST).map(([k, l]) => ['ins:' + k, l]), ['ins:', 'Kontrolsüz']] : s.tab === 'all' ? Object.entries(PUR_ST) : [];
    if (!so.some(([k]) => k === s.st)) s.st = '';
    const ps = q('#pst'); ps.hidden = !so.length;
    ps.innerHTML = `<option value="">${s.tab === 'alindi' ? 'Giriş kontrolü: hepsi' : 'Durum: hepsi'}</option>${so.map(([k, l]) => `<option value="${k}" ${s.st === k ? 'selected' : ''}>${l}</option>`).join('')}`;
    const stOk = p => !s.st || (s.st.startsWith('ins:') ? (p.inspection_status || '') === s.st.slice(4) : p.status === s.st);
    const base = (P.filter(p => pkgOk(p) && (s.tab === 'all' || inTab(p, s.tab)) && stOk(p) && (op || !s.unit || p.unit === s.unit) && (op || !s.bom || p.bom_id === +s.bom) && (!s.urg || (s.urg === 'acil') === (p.urgency === 'acil')) && (op || !s.year || (p.requested_at || '').startsWith(s.year))
      && (!s.deal || (PD[p.id] || []).some(l => l.deal_id === +s.deal))
      && (!ql || [p.item_name, p.project, p.supplier_text, supName(p.supplier_id), p.note, p.purpose, p.requester_name, ...(PD[p.id] || []).map(l => l.ref_no + ' ' + (l.customer || ''))].join(' ').toLocaleLowerCase('tr').includes(ql))));
    // talep eden listesinde yalnız şu an (sekme + diğer süzgeçler) talebi olanlar; seçili kişinin talebi kalmadıysa süzgeç temizlenir
    const who = [...new Set(base.map(p => p.requester_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
    if (s.who && !who.includes(s.who)) s.who = '';
    q('#pwho').innerHTML = `<option value="">Talep eden: herkes</option>${who.map(w => `<option ${s.who === w ? 'selected' : ''}>${esc(w)}</option>`).join('')}`;
    const rows = base.filter(p => !s.who || p.requester_name === s.who);
    if (s.tab === 'yolda') rows.sort((a, b) => (a.expected_at || '9999').localeCompare(b.expected_at || '9999')); // en yakın termin üstte
    const rowH = (p, g) => { const sn = g === 'tedarikci' ? '' : supName(p.supplier_id) || p.supplier_text || ''; return `<tr data-pid="${p.id}"><td style="white-space:nowrap">${fmtD(p.requested_at)}${PUR_OPEN.includes(p.status) && canPurchase() ? ` <button type="button" class="urgbtn${p.urgency === 'acil' ? ' on' : ''}" title="${p.urgency === 'acil' ? 'Aciliyeti kaldır' : 'Acil olarak işaretle'}">Acil</button>` : p.urgency === 'acil' && PUR_OPEN.includes(p.status) ? ' <span class="pill sp-high">Acil</span>' : ''}</td>
        <td><b style="font-weight:600">${esc(p.item_name)}</b>${hasF.has(p.id) ? ' <span title="Proforma / belge var">📎</span>' : ''}${p.bom_id && bomById(p.bom_id) ? ` <span class="chip bomchip">${esc(bomById(p.bom_id).name)}</span>` : ''}${p.package ? ` <span class="chip pkgchip" title="Tedarik planı #${p.plan_id} alım paketi">📦 ${esc(p.package)}</span>` : ''}${p.general_use ? ' <span class="chip pkgchip">Genel kullanım</span>' : ''}${(PD[p.id] || []).map(l => ` <span class="chip bomchip mono" title="Bağlı sipariş · ${esc(l.customer || '')}">${esc(l.ref_no)}</span>`).join('')}${g === 'siparis' && (PD[p.id] || []).length > 1 ? `<div class="sub">${PD[p.id].length} siparişe bağlı</div>` : ''}${p.project ? `<div class="sub">${esc(p.project)}</div>` : ''}${p.note ? `<div class="sub clamp opt">${esc(p.note)}</div>` : ''}</td>
        <td class="num">${p.qty == null ? '—' : fmtQ(p.qty)}</td><td class="num">${fmtMoney(p.total, p.currency)}</td><td>${esc(p.requester_name || '') || '<span class="sub">—</span>'}<div class="sub opt">${esc([p.unit, p.area].filter(Boolean).join(' · '))}</div></td>
        <td>${sn ? esc(sn) : ''}${p.link ? `${sn ? '<br>' : ''}<a href="${esc(safeUrl(p.link))}" target="_blank" rel="noopener" class="sub stopprop">bağlantı ↗</a>` : (sn ? '' : '<span class="sub">—</span>')}</td>
        <td>${canPurchase() && p.kind === 'alim' && PUR_OPEN.includes(p.status) ? `<select class="pstq pu-${p.status}" aria-label="Durum: ${esc(p.item_name)}">${PUR_OPEN.map(k => `<option value="${k}" ${k === p.status ? 'selected' : ''}>${PUR_ST[k]}</option>`).join('')}</select><div class="pstqc" hidden></div>` : purPill(p.status)}${p.status === 'alindi' ? ' ' + insPill(p.inspection_status) : ''}${p.status === 'alindi' && p.purchased_at ? `<div class="sub">${fmtD(p.purchased_at)}</div>` : ''}${p.status === 'siparis_verildi' ? etaTxt(p) : ''}</td></tr>`; };
    const bodyH = list => { if (!grp) return list.map(p => rowH(p, '')).join('');
      return purGroups(grp, list, PD).map(g => { const k = grp + ':' + g.key, shut = purCollapsed.has(k), bl = g.sid && (S.suppliers || []).find(x => x.id === g.sid)?.blacklisted;
        return `<tr class="grphead" tabindex="0" role="button" aria-expanded="${!shut}" data-g="${esc(k)}"><td colspan="7"><span class="gcaret">${shut ? '▸' : '▾'}</span> <b>${esc(g.name)}</b>${g.status ? ' ' + pill(g.status) : ''}${bl ? ' <span class="pill sp-high">⚠ kara liste</span>' : ''} <span class="sub">${g.rows.length} talep · ${sumPur(g.rows)}</span></td></tr>${shut ? '' : g.rows.map(p => rowH(p, grp)).join('')}`; }).join(''); };
    q('#ptbl').innerHTML = rows.length ? `<table><thead><tr><th class="nosort">Tarih</th><th class="nosort">Ürün / iş</th><th class="nosort num">Adet</th><th class="nosort num">Tutar</th><th class="nosort">Talep eden</th><th class="nosort">Tedarikçi</th><th class="nosort">Durum</th></tr></thead><tbody>
      ${bodyH(rows.slice(0, 800))}</tbody>
      <tfoot><tr class="tfoot"><td colspan="3">${rows.length} kayıt${rows.length > 800 ? ' (ilk 800)' : ''}</td><td class="num">${sumPur(rows)}</td><td colspan="3"></td></tr></tfoot></table>` : '<div class="empty">Kayıt yok.</div>';
    qa('#ptbl tr.grphead').forEach(r => { const go = () => { const k = r.dataset.g; purCollapsed.has(k) ? purCollapsed.delete(k) : purCollapsed.add(k); draw(); qa('#ptbl tr.grphead').find(x => x.dataset.g === k)?.focus(); };
      r.onclick = go; r.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }; });
    rowNav('#ptbl tr[data-pid]', 'pid', 'alimlar');
    purStatusBind(qa('#ptbl .pstq'), id => P.find(x => x.id === id), draw);
    qa('#ptbl .urgbtn').forEach(bt => bt.onclick = async e => { e.stopPropagation(); const pr = P.find(x => x.id === +bt.closest('tr').dataset.pid), nu = pr.urgency === 'acil' ? 'normal' : 'acil';
      const { error } = await sb.from('purchases').update({ urgency:nu }).eq('id', pr.id); if (error) return toast(dbErr(error), true); pr.urgency = nu; toast(nu === 'acil' ? 'Acil olarak işaretlendi' : 'Aciliyet kaldırıldı'); loadPurCount(); draw(); });
  };
  draw();
  qa('#ptab button').forEach(b => b.onclick = () => { s.tab = b.dataset.t; qa('#ptab button').forEach(x => x.classList.toggle('on', x === b)); qa('select.noopen').forEach(x => x.hidden = s.tab === 'open'); draw(); });
  q('#pq').oninput = e => { s.q = e.target.value; draw(); };
  q('#punit').onchange = e => { s.unit = e.target.value; draw(); };
  q('#pyear').onchange = e => { s.year = e.target.value; draw(); };
  q('#pwho').onchange = e => { s.who = e.target.value; draw(); };
  q('#pst').onchange = e => { s.st = e.target.value; draw(); };
  q('#pbom').onchange = e => { s.bom = e.target.value; draw(); };
  q('#ppkg') && (q('#ppkg').onchange = e => { s.pkg = e.target.value; draw(); });
  q('#pdeal') && (q('#pdeal').onchange = e => { s.deal = e.target.value; draw(); });
  q('#pgrp').onchange = e => { grp = e.target.value; savePref(PUR_GRP_KEY, grp); draw(); };
  qa('#purg button').forEach(b => b.onclick = () => { s.urg = b.dataset.u; qa('#purg button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
}
const bomById = id => (S.boms || []).find(b => b.id === id);
const bomOpts = sel => [['product', 'Ürünler'], ['project', 'Projeler'], ['pcb', 'PCB kartları']].map(([k, l]) => { const bs = (S.boms || []).filter(b => b.kind === k && (k !== 'project' || b.status !== 'iptal' || b.id === sel));
  return bs.length ? `<optgroup label="${l}">${bs.map(b => `<option value="${b.id}" ${sel === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</optgroup>` : ''; }).join('');

async function viewPurchase(id, preset){
  await loadStock();
  const p = id ? (await sb.from('purchases').select('*').eq('id', id).maybeSingle()).data : { kind:'alim', status:'talep', unit:'Mekanik', area:'Üretim', urgency:'normal', currency:'TRY', requested_at:today(), requester_name:S.profile.full_name || S.profile.email, ...(preset || {}) };
  if (!p) return shell('alimlar', `<h1>Kayıt bulunamadı</h1><p><a href="#/alimlar">Alımlara dön</a></p>`);
  const mine = p.created_by === S.profile.id, ed = canPurchase() || !id || (mine && p.status === 'talep');
  const arrOk = id && p.status === 'siparis_verildi' && p.kind !== 'kontrol' && (mine || p.requester === S.profile.id || canPurchase()); // talebi açan da kapatabilir
  const v = k => esc(p[k] ?? '');
  const tx = (k, l, hint, t) => `<label class="f">${l}${hint ? ` <span class="hint">${hint}</span>` : ''}<input type="${t || 'text'}" ${t === 'number' ? 'step="any"' : ''} name="${k}" value="${v(k)}"></label>`;
  const it = p.item_id ? itemById(p.item_id) : null;
  const ins = id && p.inspection_status && p.inspection_status !== 'bekliyor' ? (await sb.from('purchase_inspections').select('*').eq('purchase_id', id).is('voided_at', null).maybeSingle()).data : null;
  const insOld = id ? (await sb.from('purchase_inspections').select('*').eq('purchase_id', id).not('voided_at', 'is', null).order('inspected_at', { ascending:false })).data || [] : [];   // geri alınmış eski kontroller (kayıt tutulur)
  // bağlı siparişler RPC'den: yalnız-Muhasebe siparişleri okuyamaz ama ayrıntıyı görmeli
  const links = id ? ((await sb.rpc('purchase_deal_info', { p_purchase:id })).data || []) : [], ncrs = id ? await ncrLinked('purchase', id) : [];
  // bağlı sipariş seçici: üretim panosundaki görünümle (no · müşteri · ürünler); önce Üretimde, Beklemede, Açık fırsatlar, en sonda Gönderilenler
  const dealItems = dealPickItems(links);
  const pdRow = l => `<tr style="cursor:default"><td>${cbxHtml('pd_deal', dealItems, l && l.deal_id, { label:'Sipariş', ph:'Sipariş no, müşteri ya da açıklama yaz…' })}</td><td><input type="text" name="pd_note" maxlength="200" value="${esc(l && l.note || '')}" placeholder="isteğe bağlı" aria-label="Not"></td><td><button type="button" class="linkbtn pddel" aria-label="Satırı sil">sil</button></td></tr>`;
  const supItems = [...S.suppliers.map(s => ({ v:s.id, label:s.name + (s.blacklisted ? ' ⚠ kara liste' : '') })), { v:'__other', label:'Diğer — elle yaz', group:'Listede yok' }];
  const supCur = p.supplier_id || (p.supplier_text ? '__other' : '');
  const kv = (k, x) => x ? `<dt>${k}</dt><dd>${x}</dd>` : '';
  const pdCard = l => `<div class="pdcard"><div>${S.deals.some(d => d.id === l.deal_id) ? `<a href="#/kayit/${l.deal_id}" class="mono">${esc(l.ref_no)}</a>` : `<span class="mono">${esc(l.ref_no)}</span>`} · <b style="font-weight:600">${esc(l.customer || '')}</b> ${pill(l.status)}</div>
    <dl class="kv">${kv('Ülke', esc(l.country))}${kv('Açıklama', esc(l.description))}${kv('Ürünler', (l.items || []).map(i => `${esc(i.name)} × ${fmtN(i.qty)}`).join('<br>'))}${kv('Planlanan sevk', l.planned_ship_date && fmtD(l.planned_ship_date))}${kv('İstenen sevk', l.requested_ship_date && fmtD(l.requested_ship_date))}${kv('Sevk tarihi', l.ship_date && fmtD(l.ship_date))}${kv('Sevk ayı', !l.ship_date && l.ship_month && fmtM(l.ship_month))}${kv('Not', esc(l.note))}</dl></div>`;
  // giriş kontrol formu (yalnız Kalite / Depo / Yönetici okuyabilir; diğerlerinde boş döner)
  const kdf = ins && canIns() ? (await sb.from('kys_records').select('id,record_no').eq('code', KD).eq('kind', 'form').eq('data->>purchase_id', String(id)).is('cancelled_at', null).maybeSingle()).data : null;
  const insBox = !id || !p.inspection_status ? '' : p.inspection_status === 'bekliyor'
    ? `<div class="banner info" id="pins"><b>Giriş kontrolü bekliyor.</b> Malzeme teslim alındı; giriş kontrol formu (FR-KD-01) kaydedilince karar stoğa işlenir.${canIns() ? `
      <p style="margin:8px 0 0"><a class="btn sm primary" href="${kdHref('alim=' + id)}">Giriş kontrol formunu doldur</a></p>` : ' Kalite, Depo / Stok ya da Yönetici formu doldurur.'}</div>`
    : `<section class="panel mt"><h2>Giriş kontrolü ${insPill(p.inspection_status)}</h2><dl class="kv">${ins ? `<dt>Kontrol eden</dt><dd>${esc(ins.inspected_by_name || '')} · ${fmtDT(ins.inspected_at)}</dd>${ins.note ? `<dt>Not</dt><dd>${esc(ins.note)}</dd>` : ''}${ins.deviation_note ? `<dt>Sorun / sapma</dt><dd class="amber-txt" style="white-space:pre-wrap">${esc(ins.deviation_note)}</dd>` : ''}<dt>Stok</dt><dd>${ins.stocked ? `Stoğa girdi (${fmtQ(ins.qty)})` : ins.result === 'kaldi' ? 'Girmedi (kaldı)' : 'Stoksuz kalem'}</dd>` : ''}${kdf ? `<dt>Form</dt><dd><a class="mono" href="${kdHref('r=' + kdf.id)}">${esc(kdf.record_no)}</a></dd>` : ''}</dl></section>`;
  const insHist = insOld.length ? `<section class="panel mt"><h2>Önceki giriş kontrolleri <span class="sub">alım geri alındı</span></h2><ul class="sugg">${insOld.map(o => `<li>${insPill(o.result)} <span class="sub">${esc(o.inspected_by_name || '')} · ${fmtDT(o.inspected_at)}</span>${o.deviation_note ? ` · <span class="amber-txt">${esc(o.deviation_note)}</span>` : ''}${o.note ? ` · ${esc(o.note)}` : ''} <span class="sub">· geçersiz: ${esc(o.voided_by_name || '')} ${fmtDT(o.voided_at)}</span></li>`).join('')}</ul></section>` : '';
  shell(id ? 'alimlar' : 'alim-yeni', `<p><a href="#/alimlar">← Alımlar</a></p>
  <div class="pagehead"><div><h1>${id ? esc(p.item_name) : 'Yeni alım talebi'}</h1>${id ? `<p class="lede">${esc(p.source || 'Sitede açıldı')}${p.requester_name ? ' · talep eden ' + esc(p.requester_name) : ''}</p>` : '<p class="lede">Talep açıldıktan sonra Satın alma (ya da Depo / Stok, Üretim, Sipariş, Yönetici) onaylayıp siparişini takip eder.</p>'}${ncrChips(ncrs)}</div>
    ${id ? `<div style="display:flex;gap:8px;align-items:center">${purPill(p.status)}${insPill(p.inspection_status)}${p.kind === 'alim' ? ncrBtn('purchase', id, 'btn') : ''}${(can('admin') || (mine && p.status === 'talep')) ? '<button class="btn danger" id="pdel">Sil</button>' : ''}</div>` : ''}</div>
  ${arrOk ? `<div class="banner info" id="parr"><b>Malzeme yolda.</b> Sipariş verildi${p.ordered_at ? ' ' + fmtD(p.ordered_at) : ''}${p.expected_at ? ` · tahmini termin <b class="${p.expected_at < today() ? 'late-txt' : ''}">${fmtD(p.expected_at)}</b>` : ''}. Elinize ulaştıysa teslim alındı deyin (ardından giriş kontrolü yapılır); gelmediyse satın almaya bildirin.
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px" id="parbtn"><button class="btn sm primary" id="parok" type="button">Teslim alındı</button><button class="btn sm" id="parno" type="button">Henüz gelmedi</button></div></div>` : ''}
  ${insBox}${insHist}
  ${id && canPurchase() ? `<div class="pstatbox"><div class="pstatrow"><label class="f pstatf" for="pstsel">Talebin durumu</label>
      <select id="pstsel">${Object.entries(PUR_ST).map(([k, l]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${l}${p.status === k ? ' (şu anki)' : ''}</option>`).join('')}</select>
      <button class="btn primary" id="pstok" type="button" disabled>Durumu kaydet</button><span id="pshint" class="late-txt" style="margin-left:8px"></span><button class="btn" id="pstno" type="button" hidden>Vazgeç</button></div>
    <div id="pstconf" class="pstconf" hidden></div></div>` : ''}
  <div class="grid sup-grid"><div><form id="puf" class="fs" novalidate><fieldset ${ed ? '' : 'disabled'} class="plainfs">
    <div class="row">${'<label class="f">Tür' + stkSel('kind', { alim:'Alım', kontrol:'Kontrol / takip' }, p.kind) + '</label>'}<label class="f">Birim${arrSel('unit', PUR_UNIT, p.unit, '—')}</label><label class="f">Kullanım alanı${arrSel('area', PUR_AREA, p.area, '—')}</label></div>
    <div class="row r2"><label class="f">Ürün / iş adı<input type="text" name="item_name" value="${v('item_name')}" required></label><label class="f">Stoktaki parça <span class="hint">bağlarsanız "Teslim alındı"da stoğa girer</span><input type="text" name="item_link" list="itemlist2" value="${esc(it ? it.name : '')}" autocomplete="off"></label></div>
    <div class="row">${tx('qty', 'Adet', '', 'number')}${tx('unit_price', 'Birim fiyat (KDV dahil)', '', 'number')}<label class="f">Para birimi${stkSel('currency', { TRY:'TRY', USD:'USD', EUR:'EUR' }, p.currency || 'TRY')}</label></div>
    <div class="row r2"><label class="f">İlgili ürün / proje <span class="hint">raporda bu başlıkta görünür</span><select name="bom_id"><option value="">—</option>${bomOpts(p.bom_id)}</select></label>${tx('project', 'Proje / sipariş notu', 'ör. ACRPO-540, ARGE denemesi')}</div>
    <div class="row r2"><label class="f">Aciliyet${stkSel('urgency', { acil:'Acil', normal:'Acil değil' }, p.urgency || 'normal', '—')}</label>${tx('priority', 'Ne zamana', 'ör. 1 hafta içinde')}</div>
    <div class="row r2"><div class="f"><span>Tedarikçi</span>${cbxHtml('sup', supItems, supCur, { field:'supplier_id', label:'Tedarikçi', ph:'Tedarikçi ara…' })}</div><div id="suptxt" ${supCur === '__other' ? '' : 'hidden'}>${tx('supplier_text', 'Tedarikçi (elle yaz)', 'listede yoksa')}</div></div>
    ${tx('link', 'Bağlantı', 'ürün sayfası, proforma, Drive')}
    <div class="row r2">${tx('requester_name', 'Talep eden')}${tx('requested_at', 'Talep tarihi', '', 'date')}</div>
    ${canPurchase() ? `<div class="row r2">${tx('expected_at', 'Tahmini termin', 'Sipariş verildi için zorunlu', 'date')}${tx('purchased_at', 'Teslim tarihi', 'Teslim alındı olunca kendiliğinden', 'date')}</div>` : ''}
    <label class="chk" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:4px 0 8px;font-size:14px;cursor:pointer"><input type="checkbox" name="general_use" ${p.general_use ? 'checked' : ''}> Genel kullanım <span class="hint">birkaç siparişi etkileyen ya da ofis içi alım; işaretliyken aşağıya sipariş de eklenebilir</span></label>
    <div style="margin:4px 0 12px"><div style="font-weight:600;font-size:13px;margin-bottom:6px">Bağlı siparişler <span class="hint">bu talep hangi siparişlerle ilgili; adet siparişlere bölünmez</span></div>
      <div class="tablewrap"><table><thead><tr><th class="nosort">Sipariş</th><th class="nosort">Not</th><th class="nosort"></th></tr></thead><tbody id="pdrows">${[...links, ...Array(Math.max(0, 2 - links.length)).fill(null)].map(pdRow).join('')}</tbody></table></div>
      ${ed ? '<p style="margin:6px 0 0"><button type="button" class="btn sm" id="pdadd">+ Satır ekle</button></p>' : ''}</div>
    <label class="f">Kullanım amacı<input type="text" name="purpose" value="${v('purpose')}"></label>
    <label class="f">Not<textarea name="note" rows="3">${v('note')}</textarea></label>
    ${ed ? `<p><button class="btn primary">${id ? 'Kaydet' : 'Talebi aç'}</button></p>` : '<p class="note">Bu kaydı yalnızca Satın alma, Depo / Stok, Üretim, Sipariş ya da Yönetici değiştirebilir.</p>'}
  </fieldset></form><datalist id="itemlist2">${S.items.map(i => `<option value="${esc(i.name)}">`).join('')}</datalist>
    ${links.length ? `<section class="panel mt"><h2>Bağlı sipariş${links.length > 1 ? 'ler' : ''}</h2>${links.map(pdCard).join('')}</section>` : ''}</div>
  <aside>${id ? `<section class="panel"><h2>Özet</h2><dl class="kv"><dt>Tutar</dt><dd><b>${fmtMoney(p.total, p.currency)}</b></dd><dt>Durum</dt><dd>${purPill(p.status)}</dd>${p.ordered_at ? `<dt>Sipariş verildi</dt><dd>${fmtD(p.ordered_at)}</dd>` : ''}${p.expected_at && p.status !== 'alindi' ? `<dt>Tahmini termin</dt><dd class="${p.status === 'siparis_verildi' && p.expected_at < today() ? 'late-txt' : ''}">${fmtD(p.expected_at)}</dd>` : ''}${p.general_use ? '<dt>Kullanım</dt><dd>Genel kullanım</dd>' : ''}${p.purchased_at ? `<dt>Alındı</dt><dd>${fmtD(p.purchased_at)}</dd>` : ''}${p.received_into_stock ? '<dt>Stok</dt><dd class="ok-txt">Stoğa girdi</dd>' : ''}${p.link ? `<dt>Bağlantı</dt><dd><a href="${esc(safeUrl(p.link))}" target="_blank" rel="noopener">aç ↗</a></dd>` : ''}${p.bom_id && bomById(p.bom_id) ? `<dt>Ürün / proje</dt><dd><a href="#/bom/${p.bom_id}">${esc(bomById(p.bom_id).name)}</a></dd>` : ''}${it ? `<dt>Parça</dt><dd><a href="#/stok/${it.id}">${esc(it.name)}</a> · stok ${fmtQ(it.qty)}</dd>` : ''}</dl></section>` : `<section class="panel"><h2>İpucu</h2><p class="note" style="margin:0">Aynı tedarikçiden birden fazla parça istiyorsanız her parçayı ayrı talep olarak açın; böylece her biri ayrı takip edilir ve stoğa ayrı girer.</p></section>`}
    ${id ? `<section class="panel mt"><h2>Belgeler</h2><div id="pfl"><p class="sub">Yükleniyor…</p></div></section>
      <section class="panel mt"><h2>Dekont</h2><div id="pdk"><p class="sub">Yükleniyor…</p></div><div id="pdka"></div></section>
      <div id="pinv"></div>` : ''}
    ${id ? `<section class="panel mt"><h2>Yorumlar</h2><div id="pcl"><p class="sub">Yükleniyor…</p></div>
      <textarea id="pct" rows="2" maxlength="2000" placeholder="Yorum yaz (talep sahibi ve Satın alma görür, bildirim alır)" style="width:100%;margin-top:8px"></textarea>
      <p style="margin:6px 0 0"><button class="btn sm primary" id="pcadd" type="button">Yorum ekle</button></p></section>
      <section class="panel mt"><h2>Durum geçmişi</h2><div id="pev"><p class="sub">Yükleniyor…</p></div></section>` : ''}</aside></div>`);
  let pfN = null, pstRefresh = () => {}; // proforma dosya sayısı (Belgeler panelinden); durum seçici de kullanır
  if (id) {
    const canAdd = canPurchase() || can('muhasebe') || mine, loadF = async () => {
      const { data } = await sb.from('purchase_files').select('*').eq('purchase_id', id).order('created_at');
      const all = data || [], dk = all.filter(f => f.kind === 'dekont'), acc = can('muhasebe', 'admin');
      pfN = all.filter(f => f.kind === 'proforma').length; pstRefresh();
      fileList(q('#pfl'), all.filter(f => f.kind !== 'dekont'), { canAdd, canDel: f => f.uploaded_by === S.profile.id || can('admin'), prefix:'p/' + id, link:{ purchase_id:id }, kind:'proforma', reload:loadF });
      fileList(q('#pdk'), dk, { canAdd: acc && !p.receipt_approved_at, canDel: f => !p.receipt_approved_at && (f.uploaded_by === S.profile.id || can('admin')), prefix:'p/' + id, link:{ purchase_id:id },
        kind:'dekont', kinds:{ dekont:'Dekont' }, empty:'Dekont yüklenmedi. Ödeme yapılınca muhasebe yükler ve onaylar.', reload:loadF });
      q('#pdka').innerHTML = p.receipt_approved_at ? `<p class="ok-txt" style="margin:8px 0 0">✓ Onaylandı · ${esc(p.receipt_approved_name || '')} · ${fmtDT(p.receipt_approved_at)}</p>`
        : acc && dk.length ? `<p style="margin:8px 0 0"><button class="btn sm primary" id="pdkok" type="button">Dekontu onayla</button> <span class="sub">talebi açana bildirim gider</span></p>` : '';
      q('#pdkok') && (q('#pdkok').onclick = e => busy(e.currentTarget, async () => { const { error } = await sb.rpc('purchase_receipt_approve', { p_purchase:id }); if (error) return toast(dbErr(error), true);
        toast('Dekont onaylandı; talep sahibine bildirim gitti'); await viewPurchase(id); })); };
    loadF();
    sb.from('purchase_events').select('*').eq('purchase_id', id).order('at').then(({ data }) => { const ev = (data || []).slice(-15).reverse();
      q('#pev') && (q('#pev').innerHTML = ev.length ? `<ul class="pclist">${ev.map(e => `<li><div>${e.old_status ? purPill(e.old_status) + ' → ' : ''}${purPill(e.new_status)}</div><div class="sub">${esc(e.actor_name || '')} · ${fmtDT(e.at)}${e.note ? ' · ' + esc(e.note) : ''}</div></li>`).join('')}</ul>` : '<p class="sub" style="margin:0">Bu özellik eklendikten sonraki durum değişiklikleri burada görünür.</p>'); });
    if (p.invoice_id && canInv()) sb.from('purchase_invoices').select('id,period,inv_date,supplier_name,invoice_no,total_try').eq('id', p.invoice_id).maybeSingle().then(({ data: iv }) => {
      if (iv && q('#pinv')) q('#pinv').innerHTML = `<section class="panel mt"><h2>Fatura</h2><dl class="kv"><dt>Fatura</dt><dd><a href="#/fatura/${iv.id}">${esc(iv.invoice_no || 'numarasız')}</a></dd><dt>Tarih</dt><dd>${fmtD(iv.inv_date)} · ${MONTHS_LONG[+iv.period.slice(5, 7) - 1]} ${iv.period.slice(0, 4)} raporunda</dd><dt>Tedarikçi</dt><dd>${esc(iv.supplier_name || '')}</dd><dt>Genel toplam</dt><dd>${fmtTL2(iv.total_try)}</dd></dl></section>`; });
  }
  if (id) { const loadC = async () => { const { data } = await sb.from('purchase_comments').select('*').eq('purchase_id', id).order('created_at');
      q('#pcl').innerHTML = (data || []).length ? `<ul class="pclist">${data.map(c => `<li><div><b>${esc(c.author_name || '')}</b> <span class="sub">${fmtDT(c.created_at)}</span>${c.author === S.profile.id || can('admin') ? ` <button class="linkbtn pcdel" data-c="${c.id}" type="button">sil</button>` : ''}</div><div style="white-space:pre-wrap">${esc(c.body)}</div></li>`).join('')}</ul>` : '<p class="sub" style="margin:0">Henüz yorum yok.</p>';
      qa('.pcdel').forEach(b => b.onclick = async () => { const { error } = await sb.from('purchase_comments').delete().eq('id', +b.dataset.c); if (error) return toast(dbErr(error), true); loadC(); }); };
    loadC();
    q('#pcadd').onclick = async () => { const t = q('#pct').value.trim(); if (!t) return toast('Yorum yaz', true);
      const { error } = await sb.rpc('purchase_comment_add', { p_purchase:id, p_body:t }); if (error) return toast(dbErr(error), true);
      q('#pct').value = ''; toast('Yorum eklendi'); loadC(); }; }
  q('#puf').onsubmit = e => {
    e.preventDefault(); return busy(e, async () => { const f = e.target, g = n => f[n] ? f[n].value.trim() : '';
    if (!g('item_name')) return toast('Ürün / iş adı girin', true);
    if (f.supplier_id.value === '__other' && !g('supplier_text')) return toast('Tedarikçi adını yazın', true);
    const link = g('item_link'), li = link ? S.items.find(i => i.name.toLocaleLowerCase('tr') === link.toLocaleLowerCase('tr')) : null;
    if (link && !li) return toast('Stoktaki parça listede yok; listeden seçin ya da boş bırakın', true);
    const o = { kind:f.kind.value, unit:f.unit.value || null, area:f.area.value || null, item_name:g('item_name'), item_id:li ? li.id : null, qty:num0(g('qty')), unit_price:num0(g('unit_price')),
      currency:f.currency.value, bom_id:f.bom_id.value ? +f.bom_id.value : null, project:g('project') || null, urgency:f.urgency.value || null, priority:g('priority') || null, supplier_id:/^\d+$/.test(f.supplier_id.value) ? +f.supplier_id.value : null,
      supplier_text:g('supplier_text') || null, general_use:f.general_use.checked, link:normUrl(g('link')), requester_name:g('requester_name') || null, requested_at:g('requested_at') || null, purpose:g('purpose') || null, note:g('note') || null };
    if (o.qty != null && o.unit_price != null) o.total = Math.round(o.qty * o.unit_price * 100) / 100;
    if (f.purchased_at) o.purchased_at = g('purchased_at') || null;
    if (f.expected_at) o.expected_at = g('expected_at') || null;
    const pd = [...q('#pdrows').rows].map(tr => ({ deal_id:+tr.querySelector('input[name=pd_deal]').value || null, note:tr.querySelector('input[name=pd_note]').value.trim() || null })).filter(r => r.deal_id);
    if (new Set(pd.map(r => r.deal_id)).size !== pd.length) return toast('Aynı sipariş iki kez seçilmiş', true);
    if (!id) { o.requester = S.profile.id; o.status = 'talep'; o.source = 'Sitede açıldı';
      const { data, error } = await sb.from('purchases').insert(o).select('id').single(); if (error) return toast(dbErr(error), true);
      const r = pd.length ? await sb.rpc('purchase_deals_set', { p_purchase:data.id, p_rows:pd }) : {};
      toast(r.error ? 'Talep açıldı ama bağlı siparişler kaydedilemedi: ' + dbErr(r.error) : 'Talep açıldı', !!r.error); location.hash = '#/alimlar/' + data.id; return; }
    const { error } = await sb.from('purchases').update(o).eq('id', id); if (error) return toast(dbErr(error), true);
    const r = await sb.rpc('purchase_deals_set', { p_purchase:id, p_rows:pd }); if (r.error) return toast('Bağlı siparişler kaydedilemedi: ' + dbErr(r.error), true);
    toast('Kaydedildi'); await viewPurchase(id);
  }); };
  cbxBind(q('#puf'), 'sup', () => supItems, (b, it) => { q('#suptxt').hidden = !(it && it.v === '__other'); });
  cbxBind(q('#puf'), 'pd_deal', () => dealItems);
  { const body = q('#pdrows');
    q('#pdadd') && (q('#pdadd').onclick = () => body.insertAdjacentHTML('beforeend', pdRow(null)));
    body.onclick = e => { const b = e.target.closest('.pddel'); if (!b) return; const tr = b.closest('tr');
      if (body.rows.length > 1) tr.remove(); else qa('input', tr).forEach(i => { i.value = ''; }); }; }
  // durum tek tıkla değişmez: listeden seç → "Durumu kaydet"
  if (q('#pstsel')) { const sel = q('#pstsel'), box = q('#pstconf'), ok = q('#pstok'), no = q('#pstno');
    const clear = () => { sel.value = p.status; box.hidden = true; box.innerHTML = ''; ok.disabled = true; ok.removeAttribute('aria-disabled'); ok.classList.remove('is-off'); q('#pshint').textContent = ''; no.hidden = true; sel.classList.remove('pend'); };
    sel.onchange = () => { const ns = sel.value; if (ns === p.status) return clear();
      const back = p.status === 'alindi' && p.received_into_stock && p.item_id && +p.qty > 0 && PUR_PRE.includes(ns);
      const warn = ns === 'alindi' && p.kind === 'alim' ? 'Kaydedince giriş kontrolü beklemeye girer; stoğa kontrol sonucundan sonra girer.' : ns === 'alindi' && p.item_id && !p.received_into_stock && +p.qty > 0 ? `Kaydedince ${fmtQ(p.qty)} adet stoğa girer.`
        : back ? `Kaydedince stoğa girmiş ${fmtQ(p.qty)} adet geri düşülür.` : '';
      const needPf = ns === 'proforma' && !pfN, needEta = ns === 'siparis_verildi';
      box.innerHTML = `<div>${purPill(p.status)} → ${purPill(ns)} <span class="sub">· kaydetmeden değişmez</span></div>${warn ? `<div class="sub">${warn}</div>` : ''}${needPf ? '<div class="late-txt">Önce Belgeler bölümünden proforma yükleyin.</div>' : ''}
        ${needEta ? `<label class="f" style="max-width:220px;margin-top:6px">Tahmini termin <span class="hint">zorunlu; o gün talebi açana "geldi mi?" diye sorulur</span><input type="date" id="pseta" value="${esc(p.expected_at || '')}" min="${today()}"></label>` : ''}`;
      const eta = q('#pseta'), sync = () => { const off = needEta && !(eta && eta.value); ok.classList.toggle('is-off', off); ok.setAttribute('aria-disabled', String(off)); q('#pshint').textContent = off ? 'Önce tahmini termini girin' : ''; };
      if (eta) eta.oninput = sync;
      box.hidden = false; ok.disabled = needPf; sync(); no.hidden = false; sel.classList.add('pend'); };
    pstRefresh = () => { if (sel.classList.contains('pend')) sel.onchange(); };
    no.onclick = clear;
    ok.onclick = async () => { const ns = sel.value; if (ns === p.status) return;
      if (ok.getAttribute('aria-disabled') === 'true') return fErr(q('#pseta'), 'Önce tahmini termini girin');
      const up = { status:ns }; if (ns === 'siparis_verildi') { up.expected_at = (q('#pseta') || {}).value; if (!up.expected_at) return toast('Tahmini termin girin', true); }
      ok.disabled = true;
      const { error } = await sb.from('purchases').update(up).eq('id', id);
      if (error) { ok.disabled = false; return toast(dbErr(error), true); }
      toast('Durum kaydedildi: ' + PUR_ST[ns]); S.stockLoaded = false; loadPurCount(); viewPurchase(id); }; }
  q('#parok') && (q('#parok').onclick = e => { if (!confirmInline(e.target, 'Talep teslim alındı olur; giriş kontrolü sonrası stoğa girer. Onaylamak için tekrar bas')) return;
    busy(e.currentTarget, async () => { const { error } = await sb.rpc('purchase_arrived', { p_purchase:id }); if (error) return toast(dbErr(error), true);
      toast('Teslim alındı; giriş kontrolü bekliyor'); S.stockLoaded = false; loadPurCount(); await viewPurchase(id); }); });
  q('#parno') && (q('#parno').onclick = () => { q('#parbtn').innerHTML = `<input type="text" id="parnote" maxlength="300" placeholder="Not (isteğe bağlı)" style="flex:1;min-width:200px"><button class="btn sm primary" id="parsend" type="button">Satın almaya bildir</button>`;
    q('#parsend').onclick = e => busy(e.currentTarget, async () => { const { error } = await sb.rpc('purchase_not_arrived', { p_purchase:id, p_note:q('#parnote').value.trim() || null }); if (error) return toast(dbErr(error), true);
      toast('Satın almaya bildirildi; yeni termin girilince o gün tekrar sorulur'); await viewPurchase(id); }); });
  q('#pdel') && (q('#pdel').onclick = async () => { if (!confirmTwice(q('#pdel'), 'Emin misin? Tekrar bas')) return;
    const { error } = await sb.from('purchases').delete().eq('id', id); if (error) return toast(dbErr(error), true); toast('Silindi'); location.hash = '#/alimlar'; });
}

// ---------------------------------------------------------------- ÜRETİM TEDARİK PLANI
// Ürün adetleri (üretimdeki siparişlerden) → BOM × adet → stok düşülür → net eksik → sipariş katı/min. sipariş ile yuvarlanır
// → tedarikçiye göre alım paketleri (adı değiştirilebilir) → USD toplam → yönetici + muhasebe → onay → alım talepleri.
const PLAN_ST = { taslak:'Taslak', gonderildi:'Onay bekliyor', onaylandi:'Onaylandı', alimlar:'Alım talepleri açıldı', iptal:'İptal' };
const canSeePlan = () => can('admin', 'muhasebe', 'purchasing', 'production', 'stock', 'orders');
const canPlan = () => can('admin', 'production', 'purchasing', 'stock', 'orders');
const planPill = s => `<span class="pill pl-${s}">${PLAN_ST[s] || s}</span>`;
const fmtUSD2 = n => n == null || isNaN(n) ? '—' : '$' + (+n).toLocaleString('tr-TR', { maximumFractionDigits: n < 100 ? 2 : 0 });
const toUSD = (price, cur, fx) => { if (price == null || price === '') return null; const p = +price;
  if (cur === 'USD') return p; if (cur === 'EUR') return fx.eur && fx.usd ? p * fx.eur / fx.usd : null; return fx.usd ? p / fx.usd : null; };
const planProdQty = () => { const m = {}; S.deals.filter(d => d.status === 'production').forEach(d => Object.entries(d.items || {}).forEach(([c, n]) => m[c] = (m[c] || 0) + +n)); return m; };
const prodBoms = code => (S.boms || []).filter(b => b.kind === 'product' && b.product_code === code && (b.status || 'aktif') === 'aktif');
const prodHasBom = code => prodBoms(code).length > 0;
// boş BOM ürünü plana sokar ama malzeme çıkarmaz; bunu kullanıcıya göstermek için
const prodBomEmpty = code => { const bs = prodBoms(code); return !bs.length || bs.every(b => !(S.bomLineN || {})[b.id]); };
const prodBomLink = code => { const b = prodBoms(code)[0]; return b ? `<a href="#/bom/${b.id}">${esc(prodName(code))}</a>` : esc(prodName(code)); };
async function loadPlanCount(){ if (!can('admin')) { S.planPending = 0; return; } const { count } = await sb.from('supply_plans').select('id', { count:'exact', head:true }).eq('status', 'gonderildi'); S.planPending = count || 0; }
const planTotals = (lines, fx) => { let usd = 0, miss = 0; const pk = {};
  lines.forEach(l => { if (!(+l.order_qty > 0)) return; const u = toUSD(l.unit_price, l.currency, fx); const v = u == null ? null : u * l.order_qty;
    const p = pk[l.package] || (pk[l.package] = { usd:0, n:0, miss:0, lead:0 }); p.n++; p.lead = Math.max(p.lead, +l.lead_days || 0);
    if (v == null) { miss++; p.miss++; } else { usd += v; p.usd += v; } });
  return { usd, miss, pk }; };

async function viewPlans(){
  if (!canSeePlan()) return viewToday();
  shell('tedarik', `<div class="empty">Yükleniyor…</div>`);
  const { data } = await sb.from('supply_plans').select('*').order('created_at', { ascending:false }).limit(200);
  const P = data || [];
  shell('tedarik', `<div class="pagehead"><div><h1>Üretim tedarik planı</h1><p class="lede">Üretimdeki siparişleri (ve stok için yapılacak üretimi) karşılamak için neyin, ne kadar, hangi tedarikçiden alınacağını hesaplar. Aynı tedarikçiden alınacaklar tek bir <b>alım paketinde</b> toplanır (ör. Çin'den motorlar). Plan yöneticiye ve muhasebeye gönderilir; onaylanınca alım talepleri paket adıyla açılır.</p></div>
    ${canPlan() ? '<a class="btn primary" href="#/tedarik/yeni">Yeni tedarik planı</a>' : ''}</div>
    <div class="tablewrap">${P.length ? `<table><thead><tr><th class="nosort">Plan</th><th class="nosort">Ürünler</th><th class="nosort num">Tutar</th><th class="nosort">Durum</th><th class="nosort">Hazırlayan</th></tr></thead><tbody>
      ${P.map(p => `<tr data-pl="${p.id}"><td><b style="font-weight:600">${esc(p.name)}</b><div class="sub">${fmtDT(p.created_at)}</div></td>
        <td>${Object.entries(p.products || {}).filter(([, n]) => +n > 0).map(([c, n]) => `<span class="chip">${fmtN(n)}× ${esc(prodName(c))}</span>`).join(' ')}</td>
        <td class="num">${fmtUSD2(p.total_usd)}</td><td>${planPill(p.status)}</td><td>${esc(p.created_by_name || '')}</td></tr>`).join('')}</tbody></table>`
      : `<div class="empty">Henüz plan yok.${canPlan() ? ' <a href="#/tedarik/yeni">İlk planı hazırla</a>' : ''}</div>`}</div>`);
  rowNav('tr[data-pl]', 'pl', 'tedarik');
}

// plan düzenleme durumu (sayfa yenilenene kadar korunur)
let PS = null;
async function viewPlanEdit(id){
  if (!canPlan()) return viewPlans();
  await loadStock();
  if (!PS || PS.id !== (id || null)) {
    if (id) { const [{ data: p }, { data: ls }] = await Promise.all([sb.from('supply_plans').select('*').eq('id', id).maybeSingle(), sb.from('supply_plan_lines').select('*').eq('plan_id', id).order('package').order('name')]);
      if (!p) return shell('tedarik', '<h1>Plan bulunamadı</h1><p><a href="#/tedarik">Tedarik planlarına dön</a></p>'); if (p.status !== 'taslak') { toast('Yalnız taslak plan düzenlenir', true); location.hash = '#/tedarik/' + id; return; }
      PS = { id, name:p.name, products:{ ...p.products }, alt_pick:{ ...p.alt_pick }, fill_min:p.fill_min, fx_usd:p.fx_usd, fx_eur:p.fx_eur, note:p.note || '', lines:ls || [], showAll:false, calcd:true };
    } else {
      const mo = new Date().toLocaleDateString('tr-TR', { month:'long', year:'numeric' });
      let fx = {}; try { fx = JSON.parse(localStorage.getItem('planFx') || '{}'); } catch {}
      PS = { id:null, name:`${mo} üretim partisi`, products:planProdQty(), alt_pick:{}, fill_min:false, fx_usd:fx.usd || '', fx_eur:fx.eur || '', note:'', lines:[], showAll:false, calcd:false };
    }
  }
  const s = PS, inOrders = planProdQty();
  const prods = S.products.filter(p => p.active !== false && (prodHasBom(p.code) || inOrders[p.code] || +s.products[p.code]));
  const fx = { usd:+s.fx_usd || 0, eur:+s.fx_eur || 0 };
  const t = planTotals(s.lines, fx), pkgs = [...new Set(s.lines.map(l => l.package))].sort((a, b) => a.localeCompare(b, 'tr'));
  const noBom = Object.entries(s.products).filter(([c, n]) => +n > 0 && prodBomEmpty(c)).map(([c]) => prodBomLink(c));
  const vis = l => s.showAll || +l.order_qty > 0 || +l.net > 0;
  const lineRow = l => { const u = toUSD(l.unit_price, l.currency, fx), v = u == null ? null : u * (+l.order_qty || 0);
    return `<tr data-k="${esc(l.k)}"><td><b style="font-weight:600">${esc(l.name)}</b><div class="sub">${esc(l.products || '')}${l.section ? ' · ' + esc(l.section) : ''}${l.lead_days ? ` · teslim ${l.lead_days} gün` : ''}</div>
        ${l.alts && l.alts.length > 1 ? `<select class="pl-alt" data-bom="${l.bom_id}" data-grp="${esc(l.alt_group)}" aria-label="Alternatif">${l.alts.map(a => `<option value="${a.item_id}" ${a.item_id === l.item_id ? 'selected' : ''}>${esc(a.name)} (stok ${fmtQ(a.stock)})</option>`).join('')}</select>` : ''}</td>
      <td class="num">${fmtQ(l.need)}</td><td class="num">${fmtQ(l.stock)}</td><td class="num ${+l.net > 0 ? 'amber-txt' : 'sub'}">${fmtQ(l.net)}</td>
      <td class="num"><input type="number" class="pl-qty" min="0" step="1" value="${+l.order_qty || 0}" aria-label="Sipariş adedi" style="width:84px;text-align:right">${l.order_multiple || l.min_order ? `<div class="sub">${l.order_multiple ? `${fmtQ(l.order_multiple)}'li` : ''}${l.order_multiple && l.min_order ? ' · ' : ''}${l.min_order ? `min ${fmtQ(l.min_order)}` : ''}</div>` : ''}</td>
      <td class="num">${l.unit_price == null ? '<span class="amber-txt">fiyat yok</span>' : fmtMoney(l.unit_price, l.currency)}</td><td class="num">${v == null ? (l.unit_price == null || !(+l.order_qty > 0) ? '—' : '<span class="amber-txt">kur?</span>') : fmtUSD2(v)}</td>
      <td><select class="pl-pkg" aria-label="Paket">${pkgs.map(p => `<option ${p === l.package ? 'selected' : ''}>${esc(p)}</option>`).join('')}<option value="__new">+ Yeni paket…</option></select></td></tr>`; };
  shell('tedarik', `<p><a href="#/tedarik">← Tedarik planları</a></p>
    <div class="pagehead"><div><h1>${id ? 'Planı düzenle' : 'Yeni tedarik planı'}</h1><p class="lede">1) Üretilecek adetleri gir · 2) Hesapla · 3) Paketleri ve sipariş adetlerini düzenle · 4) Taslak kaydet, sonra yöneticiye ve muhasebeye gönder.</p></div></div>
    <section class="panel"><div class="grid g2"><label class="f">Plan adı<input id="plname" maxlength="200" value="${esc(s.name)}"></label>
      <label class="f">Not <span class="hint">isteğe bağlı</span><input id="plnote" maxlength="1000" value="${esc(s.note)}"></label></div>
      <h2 class="mt">1 · Üretilecekler</h2>
      <div class="tablewrap"><table class="plprod"><thead><tr><th class="nosort">Ürün</th><th class="nosort num">Siparişte</th><th class="nosort num">Plan adedi</th><th class="nosort">Malzeme listesi</th></tr></thead><tbody>
        ${prods.map(p => `<tr style="cursor:default"><td>${esc(p.name)}</td><td class="num">${inOrders[p.code] ? fmtN(inOrders[p.code]) : '<span class="sub">—</span>'}</td>
          <td class="num"><input type="number" class="pl-n" data-c="${p.code}" min="0" step="1" value="${+s.products[p.code] || 0}" style="width:80px;text-align:right" aria-label="${esc(p.name)} adedi"></td>
          <td>${!prodHasBom(p.code) ? '<span class="amber-txt">BOM yok, hesaplanamaz</span>' : prodBomEmpty(p.code) ? `<a class="amber-txt" href="#/bom/${prodBoms(p.code)[0].id}">boş, malzeme çıkmaz</a>` : '<span class="sub">var</span>'}</td></tr>`).join('')}</tbody></table></div>
      <p class="note">"Siparişte" = üretimdeki siparişlerin toplamı. Stok için fazladan üretilecekse plan adedini artır.</p>
      <div class="toolbar" style="align-items:flex-end"><label class="chk" style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="plmin" ${s.fill_min ? 'checked' : ''}> Minimum stok seviyesini de tamamla</label>
        <label class="f" style="width:150px">1 USD = TL<input type="number" id="plfx" step="0.01" min="0" value="${esc(s.fx_usd || '')}"></label>
        <label class="f" style="width:150px">1 EUR = TL<input type="number" id="plfxe" step="0.01" min="0" value="${esc(s.fx_eur || '')}"></label>
        <button class="btn primary" id="plcalc" type="button">${s.calcd ? 'Yeniden hesapla' : 'Hesapla'}</button></div></section>
    ${s.calcd ? `<section class="mt"><div class="board-head"><h2 style="margin:0">2 · Alım paketleri</h2><label class="chk" style="display:inline-flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" id="plall" ${s.showAll ? 'checked' : ''}> Stokta yeterli olanları da göster</label></div>
      <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <div class="kpi"><div class="v">${fx.usd ? fmtUSD2(t.usd) : '—'}</div><div class="l">Toplam alım (USD)</div><div class="d">${fx.usd ? (t.miss ? `${t.miss} kalemin fiyatı/kuru yok, dahil değil` : 'tüm kalemler dahil') : 'kur girin'}</div></div>
        <div class="kpi"><div class="v">${s.lines.filter(l => +l.order_qty > 0).length}</div><div class="l">Alınacak kalem</div><div class="d">${s.lines.length} kalemden</div></div>
        <div class="kpi"><div class="v">${Object.keys(t.pk).length}</div><div class="l">Alım paketi</div><div class="d">tedarikçiye göre</div></div>
        <div class="kpi"><div class="v">${Math.max(0, ...Object.values(t.pk).map(p => p.lead)) || '—'}</div><div class="l">En uzun teslim (gün)</div><div class="d">parça kartındaki teslim süresi</div></div></div>
      ${noBom.length ? `<div class="banner">BOM'u yok ya da boş olduğu için hesaba girmeyenler: <b>${noBom.join(', ')}</b>. Bunlar için malzeme çıkmadı; BOM'larına kalem ekleyin ya da gerekenleri ayrıca talep edin.</div>` : ''}
      ${pkgs.map(pk => { const L = s.lines.filter(l => l.package === pk), V = L.filter(vis), sub = t.pk[pk];
        return `<section class="panel mt plpkg" data-pkg="${esc(pk)}"><div class="board-head"><h3 style="margin:0;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input class="pl-pkname" value="${esc(pk)}" aria-label="Paket adı" style="font-weight:650;min-width:220px">
            <span class="tcount">${sub ? sub.n : 0} kalem</span></h3><span><b>${sub && fx.usd ? fmtUSD2(sub.usd) : '—'}</b>${sub && sub.miss ? ` <span class="amber-txt">(${sub.miss} kalem fiyatsız)</span>` : ''}${sub && sub.lead ? ` · teslim ${sub.lead} gün` : ''}</span></div>
          ${V.length ? `<div class="tablewrap"><table><thead><tr><th class="nosort">Parça</th><th class="nosort num">İhtiyaç</th><th class="nosort num">Stok</th><th class="nosort num">Eksik</th><th class="nosort num">Sipariş</th><th class="nosort num">Birim fiyat</th><th class="nosort num">Tutar</th><th class="nosort">Paket</th></tr></thead><tbody>${V.map(lineRow).join('')}</tbody></table></div>`
            : `<p class="tok">✓ Bu paketteki ${L.length} kalem stokta yeterli.</p>`}</section>`; }).join('')}
      <p class="mt" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="plsave" type="button">Taslak kaydet</button><span class="sub" style="align-self:center">Kaydettikten sonra plan sayfasından yöneticiye ve muhasebeye gönderilir.</span></p></section>` : ''}`);

  const keep = () => { s.name = q('#plname').value; s.note = q('#plnote').value; s.fill_min = q('#plmin').checked; s.fx_usd = q('#plfx').value; s.fx_eur = q('#plfxe').value;
    qa('.pl-n').forEach(i => s.products[i.dataset.c] = +i.value || 0);
    try { localStorage.setItem('planFx', JSON.stringify({ usd:s.fx_usd, eur:s.fx_eur })); } catch {} };
  const calc = async () => { keep(); const btn = q('#plcalc'); btn.disabled = true; btn.textContent = 'Hesaplanıyor…';
    const { data, error } = await sb.rpc('supply_plan_calc', { p_products:s.products, p_alt:s.alt_pick, p_fillmin:s.fill_min });
    btn.disabled = false; if (error) { btn.textContent = 'Hesapla'; return toast(dbErr(error), true); }
    const prev = new Map(s.lines.map(l => [l.k, l]));
    s.lines = (data || []).map(l => { const o = prev.get(l.k); return o && o.package !== o._pkg0 ? { ...l, package:o.package, _pkg0:l.package } : { ...l, _pkg0:l.package }; });
    s.calcd = true; viewPlanEdit(id); };
  q('#plcalc').onclick = calc;
  ['#plfx', '#plfxe'].forEach(sel => q(sel).onchange = () => { keep(); if (s.calcd) viewPlanEdit(id); });
  if (!s.calcd) return;
  q('#plall').onchange = e => { keep(); s.showAll = e.target.checked; viewPlanEdit(id); };
  const lineOf = el => s.lines.find(l => l.k === el.closest('tr').dataset.k);
  qa('.pl-qty').forEach(i => i.onchange = () => { keep(); lineOf(i).order_qty = Math.max(0, +i.value || 0); viewPlanEdit(id); });
  qa('.pl-pkg').forEach(sel => sel.onchange = () => { keep(); let v = sel.value;
    if (v === '__new') { v = (prompt('Yeni paketin adı (ör. Çin – motorlar)') || '').trim(); if (!v) return viewPlanEdit(id); }
    lineOf(sel).package = v.slice(0, 120); viewPlanEdit(id); });
  qa('.pl-pkname').forEach(i => i.onchange = () => { keep(); const old = i.closest('.plpkg').dataset.pkg, nv = i.value.trim().slice(0, 120);
    if (!nv) return viewPlanEdit(id); s.lines.forEach(l => { if (l.package === old) l.package = nv; }); viewPlanEdit(id); });
  qa('.pl-alt').forEach(sel => sel.onchange = () => { s.alt_pick[sel.dataset.bom + '|' + sel.dataset.grp] = +sel.value; calc(); });
  q('#plsave').onclick = async e => { keep(); if (!s.name.trim()) return toast('Plan adı girin', true);
    const fx2 = { usd:+s.fx_usd || 0, eur:+s.fx_eur || 0 }, tt = planTotals(s.lines, fx2);
    e.target.disabled = true;
    const { data: pid, error } = await sb.rpc('supply_plan_save', { p:{ id:s.id, name:s.name, note:s.note, products:s.products, alt_pick:s.alt_pick, fill_min:s.fill_min,
      fx_usd:s.fx_usd || null, fx_eur:s.fx_eur || null, total_usd:fx2.usd ? Math.round(tt.usd * 100) / 100 : null,
      lines:s.lines.map(({ alts, _pkg0, nlines, bom_id, min_qty, order_multiple, min_order, ...l }) => l) } });
    e.target.disabled = false; if (error) return toast(dbErr(error), true);
    PS = null; toast('Plan kaydedildi'); location.hash = '#/tedarik/' + pid; };
}

async function viewPlan(id){
  if (!canSeePlan()) return viewToday();
  shell('tedarik', `<div class="empty">Yükleniyor…</div>`);
  const [{ data: p }, { data: ls }, { data: pur }] = await Promise.all([sb.from('supply_plans').select('*').eq('id', id).maybeSingle(),
    sb.from('supply_plan_lines').select('*').eq('plan_id', id).order('package').order('name'), sb.from('purchases').select('id,status,qty,total,currency,package').eq('plan_id', id)]);
  if (!p) return shell('tedarik', `<h1>Plan bulunamadı</h1><p><a href="#/tedarik">Tedarik planlarına dön</a></p>`);
  const L = (ls || []).filter(l => +l.order_qty > 0), fx = { usd:+p.fx_usd || 0, eur:+p.fx_eur || 0 }, t = planTotals(L, fx), pkgs = Object.keys(t.pk).sort((a, b) => a.localeCompare(b, 'tr'));
  const P = pur || [], got = P.filter(x => x.status === 'alindi').length;
  const btn = (act, label, cls = '') => `<button class="btn ${cls}" data-pa="${act}" type="button">${label}</button>`;
  const acts = [];
  if (p.status === 'taslak' && canPlan()) acts.push(`<a class="btn" href="#/tedarik-duzenle/${id}">Düzenle</a>`, btn('gonderildi', 'Yöneticiye ve muhasebeye gönder', 'primary'));
  if (p.status === 'gonderildi' && can('admin')) acts.push(btn('onaylandi', 'Onayla', 'primary'), btn('taslak', 'Düzeltme için geri gönder'));
  const INHOUSE = 'İç üretim – 3D baskı';
  if (p.status === 'onaylandi' && can('admin', 'purchasing')) acts.push(btn('alim', `Alım taleplerini oluştur (${L.filter(l => !l.purchase_id && l.package !== INHOUSE).length} kalem)`, 'primary'));
  if (['taslak', 'gonderildi', 'onaylandi'].includes(p.status) && (can('admin') || (p.status === 'taslak' && p.created_by === S.profile.id))) acts.push(btn('iptal', 'Planı iptal et', 'danger'));
  if (p.status === 'iptal' && can('admin')) acts.push(btn('taslak', 'Yeniden aç (taslağa döner)', 'primary'), btn('sil', 'Kalıcı olarak sil', 'danger'));
  shell('tedarik', `<p><a href="#/tedarik">← Tedarik planları</a></p>
    <div class="pagehead"><div><h1>${esc(p.name)}</h1><p class="lede">${esc(p.created_by_name || '')} · ${fmtDT(p.created_at)}${p.approved_by_name ? ` · onaylayan ${esc(p.approved_by_name)} (${fmtDT(p.approved_at)})` : ''}</p></div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${planPill(p.status)}<button class="btn" id="plcsv" type="button">CSV</button><button class="btn" data-print="1" type="button">Yazdır / PDF</button></div></div>
    ${p.review_note ? `<div class="banner"><b>Yönetici notu:</b> ${esc(p.review_note)}</div>` : ''}
    <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="kpi"><div class="v">${fx.usd ? fmtUSD2(t.usd) : fmtUSD2(p.total_usd)}</div><div class="l">Toplam alım (USD)</div><div class="d">${t.miss ? `${t.miss} kalem fiyatsız, dahil değil` : 'tüm kalemler dahil'}${fx.usd ? ` · 1 USD = ${fmtN(fx.usd)} ₺` : ''}</div></div>
      <div class="kpi"><div class="v">${L.length}</div><div class="l">Alınacak kalem</div><div class="d">${pkgs.length} paket</div></div>
      <div class="kpi"><div class="v">${Object.entries(p.products || {}).filter(([, n]) => +n > 0).reduce((a, [, n]) => a + +n, 0)}</div><div class="l">Üretilecek ürün</div><div class="d">${Object.entries(p.products || {}).filter(([, n]) => +n > 0).map(([c, n]) => `${fmtN(n)} ${esc(prodName(c))}`).join(', ')}</div></div>
      <div class="kpi"><div class="v">${P.length ? `${got}/${P.length}` : '—'}</div><div class="l">Alınan talepler</div><div class="d">${P.length ? `<a href="#/alimlar?plan=${id}">Alımlarda gör →</a>` : 'talepler henüz açılmadı'}</div></div></div>
    ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
    ${acts.length ? `<section class="panel noprint">${p.status === 'gonderildi' && can('admin') ? '<label class="f">Not <span class="hint">geri gönderirken zorunlu</span><input id="plrev" maxlength="500"></label>' : ''}<p style="display:flex;gap:8px;flex-wrap:wrap;margin:${p.status === 'gonderildi' && can('admin') ? '10px' : '0'} 0 0">${acts.join('')}</p></section>` : ''}
    ${pkgs.map(pk => { const R = L.filter(l => l.package === pk), sub = t.pk[pk];
      return `<section class="panel mt"><div class="board-head"><h2 style="margin:0">${esc(pk)} <span class="tcount">${R.length}</span>${pk === INHOUSE ? ' <span class="sub" style="font-weight:400">· atölyede basılır, alım talebi açılmaz</span>' : ''}</h2><span><b>${fx.usd ? fmtUSD2(sub.usd) : '—'}</b>${sub.miss ? ` <span class="amber-txt">(${sub.miss} fiyatsız)</span>` : ''}${sub.lead ? ` · teslim ${sub.lead} gün` : ''}</span></div>
        <div class="tablewrap"><table><thead><tr><th class="nosort">Parça</th><th class="nosort num">İhtiyaç</th><th class="nosort num">Stok</th><th class="nosort num">Sipariş</th><th class="nosort num">Birim fiyat</th><th class="nosort num">Tutar</th></tr></thead><tbody>
        ${R.map(l => { const u = toUSD(l.unit_price, l.currency, fx); return `<tr style="cursor:default"><td>${l.purchase_id ? `<a href="#/alimlar/${l.purchase_id}">${esc(l.name)}</a>` : esc(l.name)}<div class="sub">${esc(l.products || '')}</div></td><td class="num">${fmtQ(l.need)}</td><td class="num">${fmtQ(l.stock)}</td><td class="num"><b>${fmtQ(l.order_qty)}</b></td>
          <td class="num">${l.unit_price == null ? '<span class="amber-txt">fiyat yok</span>' : fmtMoney(l.unit_price, l.currency)}</td><td class="num">${u == null ? '—' : fmtUSD2(u * l.order_qty)}</td></tr>`; }).join('')}</tbody></table></div></section>`; }).join('') || '<div class="empty mt">Bu planda alınacak kalem yok.</div>'}`);
  qa('[data-pa]').forEach(b => b.onclick = async () => { const a = b.dataset.pa;
    if ((a === 'iptal' || a === 'sil') && !b.dataset.ok) { b.dataset.ok = 1; b.textContent = a === 'sil' ? 'Plan ve kalemleri kalıcı silinir. Tekrar bas' : 'Emin misin? Tekrar bas'; return; }
    b.disabled = true;
    if (a === 'sil') { const r = await sb.rpc('supply_plan_delete', { p_id:id }); if (r.error) { b.disabled = false; return toast(dbErr(r.error), true); } toast('Plan silindi'); await loadPlanCount(); location.hash = '#/tedarik'; return; }
    const r = a === 'alim' ? await sb.rpc('supply_plan_create_purchases', { p_id:id }) : await sb.rpc('supply_plan_set_status', { p_id:id, p_status:a, p_note:(q('#plrev') || {}).value || null });
    b.disabled = false; if (r.error) return toast(dbErr(r.error), true);
    toast(a === 'alim' ? `${r.data} alım talebi oluşturuldu` : { gonderildi:'Plan yöneticiye ve muhasebeye gönderildi', onaylandi:'Plan onaylandı', taslak: p.status === 'iptal' ? 'Plan yeniden açıldı (taslak)' : 'Plan geri gönderildi', iptal:'Plan iptal edildi' }[a]);
    if (a === 'alim') loadPurCount(); await loadPlanCount(); viewPlan(id); });
  q('#plcsv').onclick = () => { const head = ['Paket', 'Parça', 'Ürünler', 'İhtiyaç', 'Stok', 'Eksik', 'Sipariş adedi', 'Birim fiyat', 'Para birimi', 'Tutar (USD)', 'Teslim (gün)'];
    const lines = [head, ...L.map(l => { const u = toUSD(l.unit_price, l.currency, fx); return [l.package, l.name, l.products || '', l.need, l.stock, l.net, l.order_qty, l.unit_price ?? '', l.currency || '', u == null ? '' : (u * l.order_qty).toFixed(2), l.lead_days ?? '']; })]
      .map(r => r.map(c => `"${csvSafe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines], { type:'text/csv;charset=utf-8' })); a.download = `tedarik-plani-${id}.csv`; a.click(); };
}

// ---------------------------------------------------------------- TEDARİKÇİLER + SİTE HESAPLARI
const SUP_KIND = { tedarikci:'Tedarikçi', kargo:'Kargo / lojistik' };
const ACC_KIND = { tedarikci:'Tedarikçi sitesi', kargo:'Kargo', diger:'Diğer (mail, muhasebe, internet…)' };
const tdState = { kind:'', acc:'', grp:'' };
const SUP_GRP = { elektronik:'Elektronik & komponent', robotik:'Robotik & hobi siteleri', elektrik:'Elektrik & otomasyon', motor:'Motor, sürücü & yurt dışı üretici',
  imalat:'Talaşlı imalat, lazer & yüzey işlem', baglanti:'Bağlantı elemanı, rulman & hammadde', baski:'3D baskı & filament', ambalaj:'Ambalaj & sandık',
  pazar:'Pazar yeri & genel alışveriş', kargo:'Kargo & gümrük', hizmet:'Hizmet & diğer' };
const SUP_CERT = { '9001':'ISO 9001', '14001':'ISO 14001', AS9100:'AS9100', AS9102:'AS9102', CoC:'CoC' };
const SUP_TYPE = { alt_yuklenici:'Alt yüklenici', mal:'Mal', hizmet:'Hizmet', online:'Online alım' };
const copyTxt = async (t, btn) => { try { await navigator.clipboard.writeText(t || ''); toast('Kopyalandı'); } catch { toast('Kopyalanamadı', true); } };
// tek hesap satırı (şifre gizli, göster / kopyala)
const accCells = a => `<td><b style="font-weight:600">${esc(a.name)}</b>${a.url ? `<div><a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener" class="sub stopprop">${esc(a.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40))} ↗</a></div>` : ''}</td>
  <td class="mono">${a.username ? `${esc(a.username)} <button type="button" class="linkbtn acopy" data-v="${esc(a.username)}" title="Kullanıcı adını kopyala">kopyala</button>` : '<span class="sub">—</span>'}</td>
  <td class="mono" style="white-space:nowrap">${a.password ? `<span class="pwv" data-pw="${esc(a.password)}">••••••••</span> <button type="button" class="linkbtn pwshow">göster</button> · <button type="button" class="linkbtn acopy" data-v="${esc(a.password)}">kopyala</button>` : '<span class="sub">—</span>'}</td>`;
const bindAccCells = root => {
  qa('.acopy', root).forEach(b => b.onclick = e => { e.stopPropagation(); copyTxt(b.dataset.v); });
  qa('.pwshow', root).forEach(b => b.onclick = e => { e.stopPropagation(); const s = b.previousElementSibling, on = b.textContent === 'göster';
    s.textContent = on ? s.dataset.pw : '••••••••'; b.textContent = on ? 'gizle' : 'göster'; });
};
const accForm = (a, sups) => `<form id="accf" class="fs plain" novalidate><input type="hidden" name="id" value="${a.id || ''}">
  <div class="row r4"><label class="f">Site / hesap adı<input type="text" name="name" value="${esc(a.name || '')}"></label><label class="f">Tür${stkSel('kind', ACC_KIND, a.kind || 'tedarikci')}</label>
    <label class="f" style="grid-column:span 2">Bağlı tedarikçi<select name="supplier_id"><option value="">—</option>${sups.map(s => `<option value="${s.id}" ${a.supplier_id === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label></div>
  <div class="row r4"><label class="f" style="grid-column:span 2">Adres<input type="text" name="url" value="${esc(a.url || '')}" placeholder="https://"></label><label class="f">Kullanıcı / e-posta<input type="text" name="username" value="${esc(a.username || '')}" autocomplete="off"></label><label class="f">Şifre<input type="text" name="password" value="${esc(a.password || '')}" autocomplete="off"></label></div>
  <div class="row r2"><label class="f">Telefon<input type="text" name="phone" value="${esc(a.phone || '')}"></label><label class="f">Not<input type="text" name="note" value="${esc(a.note || '')}"></label></div>
  <p style="display:flex;gap:8px"><button class="btn primary">${a.id ? 'Kaydet' : 'Hesabı ekle'}</button><button type="button" class="btn" id="acccancel">Vazgeç</button>${a.id ? '<button type="button" class="btn danger" id="accdel">Sil</button>' : ''}</p>
  <p class="note" style="margin:0">Kimlik numarası, kart ya da banka bilgisi buraya yazılmaz.</p></form>`;
const bindAccForm = (box, a, done) => {
  const f = q('#accf', box); if (!f) return;
  q('#acccancel', box).onclick = () => { box.innerHTML = ''; };
  f.onsubmit = async e => { e.preventDefault(); const g = n => f[n].value.trim() || null; if (!g('name')) return toast('Site adı girin', true);
    const o = { name:g('name'), kind:f.kind.value, supplier_id:f.supplier_id.value ? +f.supplier_id.value : null, url:normUrl(g('url')), username:g('username'), password:g('password'), phone:g('phone'), note:g('note'), updated_by:S.profile.id, updated_at:new Date().toISOString() };
    const r = a.id ? await sb.from('supplier_accounts').update(o).eq('id', a.id) : await sb.from('supplier_accounts').insert(o);
    if (r.error) return toast(dbErr(r.error), true); toast('Hesap kaydedildi'); done(); };
  q('#accdel', box) && (q('#accdel', box).onclick = async () => { if (!confirmTwice(q('#accdel', box), 'Emin misin? Tekrar bas')) return;
    const { error } = await sb.from('supplier_accounts').delete().eq('id', a.id); if (error) return toast(dbErr(error), true); toast('Hesap silindi'); done(); });
};

const SUP_RISK = { 'Düşük':'Düşük', 'Orta':'Orta', 'Yüksek':'Yüksek', 'Kritik':'Kritik' };
const supRiskPill = s => `${s.risk_level ? ` <span class="pill ${s.risk_level === 'Kritik' || s.risk_level === 'Yüksek' ? 'sp-high' : s.risk_level === 'Orta' ? 'p-amber' : 'p-green'}">risk ${esc(s.risk_level.toLocaleLowerCase('tr'))}</span>` : ''}${s.single_source ? ' <span class="pill p-amber">tek kaynak</span>' : ''}`;
async function viewSuppliers(id){
  if (!id && yOn('tedarikciler')) return yTed();
  const ed = canPurchase(), edq = ed || canQ();
  const [sr, ar] = await Promise.all([sb.from('suppliers').select('*').order('name'), ed ? sb.from('supplier_accounts').select('*').order('name') : Promise.resolve({ data:[] })]);
  const all = sr.data || [], ACC = ar.error ? [] : (ar.data || []);
  if (id === 'hesaplar') return viewAccounts(all, ACC);
  if (id) {
    const s = id === 'yeni' ? { name:'', kind:'tedarikci' } : all.find(x => x.id === +id);
    if (!s) return shell('tedarikciler', '<h1>Tedarikçi bulunamadı</h1><p><a href="#/tedarikciler">Tedarikçilere dön</a></p>');
    const pu = s.id ? ((await sb.from('purchases').select('id,requested_at,item_name,qty,total,currency,status').or(`supplier_id.eq.${s.id},supplier_text.ilike.%${s.name.split(' ')[0].replace(/[,%()]/g, '')}%`).order('requested_at', { ascending:false }).limit(50)).data || []) : [];
    const acc = ACC.filter(a => a.supplier_id === s.id);
    const ta = (k, l, r) => `<label class="f">${l}<textarea name="${k}" rows="${r || 2}">${esc(s[k] || '')}</textarea></label>`;
    shell('tedarikciler', `<p><a href="#/tedarikciler">← Tedarikçiler</a></p><div class="pagehead"><div><h1>${s.id ? esc(s.name) : 'Yeni tedarikçi'}</h1>${s.grp ? `<p class="lede">${esc(SUP_GRP[s.grp] || s.grp)}</p>` : ''}${s.blacklisted ? `<p class="lede late-txt">Kara listede: ${esc(s.blacklist_reason || '')}</p>` : ''}${s.approval || s.risk_level || s.single_source ? `<p class="lede">${supAppPill(s.approval)}${s.score != null ? ` · puan ${fmtQ(s.score)}` : ''}${supRiskPill(s)}</p>` : ''}</div>${s.id && can('admin') ? '<button class="btn danger" id="sdel">Sil</button>' : ''}</div>
    <div class="grid sup-grid"><div><form id="suf" class="fs" novalidate><fieldset ${edq ? '' : 'disabled'} class="plainfs">
      <div class="row r2"><label class="f">Firma adı<input type="text" name="name" value="${esc(s.name || '')}"></label><label class="f">Tür${stkSel('kind', SUP_KIND, s.kind || 'tedarikci')}</label></div>
      <div class="row r2"><label class="f">Grup${stkSel('grp', SUP_GRP, s.grp || '', '—')}</label><label class="f">Tedarik türü${stkSel('sup_type', SUP_TYPE, s.sup_type || '', '—')}</label></div>
      ${ta('contacts', 'İletişim (kişi · telefon)', 3)}<div class="row r2">${ta('emails', 'E-posta')}${ta('websites', 'Web sitesi')}</div>
      <div class="row r2">${ta('parts', 'Alınan parçalar')}${ta('products', 'Hangi ürün')}</div>${ta('notes', 'Not', 3)}
      <div class="row r2"><label class="f">Kara liste${stkSel('blacklisted', { false:'Hayır', true:'Evet' }, String(!!s.blacklisted))}</label><label class="f">Sebep<input type="text" name="blacklist_reason" value="${esc(s.blacklist_reason || '')}"></label></div>
      <h2>Onay durumu ve değerlendirme</h2>
      <div class="row r4"><label class="f">Onay durumu${stkSel('approval', SUP_APP, s.approval || '', 'Değerlendirilmedi')}</label><label class="f">Onay tarihi<input type="date" name="approval_date" value="${esc(s.approval_date || '')}"></label><label class="f">Puan <span class="hint">0–100</span><input type="number" min="0" max="100" step="any" name="score" value="${s.score ?? ''}"></label><label class="f">Değerlendirme tarihi<input type="date" name="score_date" value="${esc(s.score_date || '')}"></label></div>
      <div role="group" aria-label="Kalite belgeleri" style="margin-bottom:10px"><div class="flab">Kalite belgeleri</div><div class="certs">${Object.entries(SUP_CERT).map(([k, l]) => `<label><input type="checkbox" name="cert" value="${k}" ${(s.cert_tags || []).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
      <div class="row r2"><label class="f">Belge ayrıntısı <span class="hint">belge no, geçerlilik, akreditasyon no vb.</span><input type="text" name="certs" maxlength="500" value="${esc(s.certs || '')}"></label><label class="f">Onay notu<input type="text" name="approval_note" maxlength="1000" value="${esc(s.approval_note || '')}"></label></div>
      <div class="row r4"><label class="f">Risk seviyesi${stkSel('risk_level', SUP_RISK, s.risk_level || '', '—')}</label><label class="f">Tek kaynak${stkSel('single_source', { false:'Hayır', true:'Evet' }, String(!!s.single_source))}</label><label class="f" style="grid-column:span 2">Risk notu <span class="hint">ACR-LS-RK-03 kararı, alternatif durumu</span><input type="text" name="risk_note" maxlength="500" value="${esc(s.risk_note || '')}"></label></div>
      ${edq ? '<p><button class="btn primary">Kaydet</button></p>' : ''}</fieldset></form>
      ${s.id && ed ? `<section class="panel mt"><div class="board-head"><h2 style="margin:0">Site hesabı <span class="tcount">${acc.length}</span></h2><button class="btn sm" id="accadd">Hesap ekle</button></div>
        <div id="accbox"></div>${acc.length ? `<div class="tablewrap"><table><thead><tr><th class="nosort">Site</th><th class="nosort">Kullanıcı</th><th class="nosort">Şifre</th><th class="nosort">Telefon / not</th><th class="nosort"></th></tr></thead><tbody>${acc.map(a => `<tr data-aid="${a.id}" style="cursor:default">${accCells(a)}<td class="sub">${esc([a.phone, a.note].filter(Boolean).join(' · '))}</td><td><button class="btn sm aedit">Düzenle</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Bu firmaya kayıtlı site hesabı yok.</p>'}
        <p class="note">Hesapları yalnızca Satın alma, Depo / Stok, Üretim, Sipariş ve Yönetici görür.</p></section>
      <section class="panel mt"><h2>Başka bir kayıtla birleştir</h2><p class="note" style="margin-top:0">Aynı firma iki kez kayıtlıysa seçtiğiniz kayıt bu firmaya katılır: alımları, parçaları ve site hesapları buraya taşınır; iletişim, e-posta, web, parça ve notlar eklenir, hiçbir bilgi silinmez. Seçilen kayıt sonra kaldırılır.</p>
        <div class="row r2"><label class="f">Bu firmaya katılacak kayıt<select id="smerge"><option value="">—</option>${all.filter(x => x.id !== s.id).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label><div style="align-self:end"><button class="btn" id="smergeb">Birleştir</button></div></div></section>` : ''}</div>
    <aside>${s.id && can('kalite', 'admin') ? '<section class="panel" id="srisk" hidden></section>' : ''}${s.id ? '<section class="panel" id="skarne"><h2>Karne <span class="sub">son 12 ay</span></h2><p class="note">Yükleniyor…</p></section>' : ''}<section class="panel${s.id ? ' mt' : ''}"><h2>Alımlar</h2>${pu.length ? `<ul class="sugg">${pu.map(p => `<li><a href="#/alimlar/${p.id}">${esc(p.item_name)}</a> · ${fmtD(p.requested_at)} · ${fmtMoney(p.total, p.currency)}</li>`).join('')}</ul>` : '<p class="note">Kayıt yok.</p>'}</section></aside></div>`);
    q('#suf').onsubmit = async e => { e.preventDefault(); const f = e.target, g = n => f[n].value.trim() || null; if (!g('name')) return toast('Firma adı girin', true);
      const o = { name:g('name'), kind:f.kind.value, grp:f.grp.value || null, sup_type:f.sup_type.value || null, contacts:g('contacts'), emails:g('emails'), websites:g('websites'), parts:g('parts'), products:g('products'), notes:g('notes'), blacklisted:f.blacklisted.value === 'true', blacklist_reason:g('blacklist_reason'),
        approval:f.approval.value || null, approval_date:g('approval_date'), score:num0(g('score')), score_date:g('score_date'), certs:g('certs'), cert_tags:qa('[name=cert]', f).filter(x => x.checked).map(x => x.value), approval_note:g('approval_note'), risk_level:f.risk_level.value || null, single_source:f.single_source.value === 'true', risk_note:g('risk_note') };
      if (o.score != null && !(o.score >= 0 && o.score <= 100)) return toast('Puan 0 ile 100 arasında olmalı', true);
      const r = s.id ? await sb.from('suppliers').update(o).eq('id', s.id) : await sb.from('suppliers').insert(o).select('id').single();
      if (r.error) return toast(dbErr(r.error), true); toast('Kaydedildi'); S.stockLoaded = false; if (s.id) viewSuppliers(s.id); else location.hash = '#/tedarikciler/' + r.data.id; };
    q('#sdel') && (q('#sdel').onclick = async () => { if (!confirmTwice(q('#sdel'), 'Emin misin? Tekrar bas')) return; const { error } = await sb.from('suppliers').delete().eq('id', s.id); if (error) return toast(dbErr(error), true); toast('Silindi'); location.hash = '#/tedarikciler'; });
    q('#smergeb') && (q('#smergeb').onclick = async e => { const v = +q('#smerge').value; if (!v) return toast('Birleştirilecek kaydı seçin', true);
      if (!confirmTwice(e.target, `"${all.find(x => x.id === v).name}" buraya katılacak — tekrar bas`)) return;
      const { error } = await sb.rpc('supplier_merge', { p_keep:s.id, p_drop:v }); if (error) return toast(dbErr(error), true); toast('Birleştirildi'); S.stockLoaded = false; viewSuppliers(s.id); });
    if (q('#accbox')) { const box = q('#accbox'), open = a => { box.innerHTML = accForm(a, all); bindAccForm(box, a, () => viewSuppliers(s.id)); box.scrollIntoView({ block:'nearest' }); };
      bindAccCells(document); q('#accadd').onclick = () => open({ supplier_id:s.id, kind:s.kind === 'kargo' ? 'kargo' : 'tedarikci', name:s.name, url:(s.websites || '').startsWith('http') ? s.websites : '' });
      qa('.aedit').forEach(b => b.onclick = () => open(ACC.find(a => a.id === +b.closest('tr').dataset.aid))); }
    // tedarikçi risk kaydında (ACR-LS-RK-04) bu tedarikçiye bağlı satırlar: yalnız Kalite / Yönetici okur
    if (s.id && q('#srisk')) sb.from('kys_records').select('code,data').in('code', ['ACR-LS-RK-03', 'ACR-LS-RK-04']).eq('kind', 'row').eq('data->>supplier_id', String(s.id)).then(({ data }) => { const b = q('#srisk'); if (!b || !(data || []).length) return; b.hidden = false; b.classList.add('mb');
      b.innerHTML = `<h2>Risk kaydı <span class="sub">ACR-LS-RK-04</span></h2><ul class="sugg">${data.map(({ code, data:d }) => { const w = d.row || [], p = (+w[4] || 0) * (+w[5] || 0); return `<li><a href="#/kalite/i/${esc(code)}">${esc(w[0] || '')}</a> · ${esc(w[3] || '')} ${p ? rkLvPill(p) : ''} <span class="sub">${esc(d.st || 'Açık')}</span></li>`; }).join('')}</ul>`; });
    if (s.id) supKarne().then(K => { const b = q('#skarne'); if (!b) return; const k = K[s.id];
      b.innerHTML = `<h2>Karne <span class="sub">son 12 ay</span></h2>${k ? `<dl class="kv">${[['Zamanında teslim', k.m ? `${k.k} / ${k.m} · <b>%${Math.round(100 * k.k / k.m)}</b>` : '<span class="sub">termini girilmiş teslim yok</span>'], ['Giriş kontrolü', k.gec + k.sar + k.kal ? `${k.gec} geçti · ${k.sar} şartlı · <span class="${k.kal ? 'late-txt' : ''}">${k.kal} kaldı</span>` : '<span class="sub">kayıt yok</span>'], ['Uygunsuzluk', k.ncr]].map(([a, v]) => `<dt>${a}</dt><dd>${v}</dd>`).join('')}</dl>` : '<p class="note">Son 12 ayda termini girilmiş teslim, giriş kontrolü veya uygunsuzluk yok.</p>'}
        <p class="note">Zamanında = teslim tarihi ≤ son girilen termin. Yıllık değerlendirmede "Puan" alanına buradan bakarak girin.</p>`; });
    return;
  }
  const st = tdState;
  shell('tedarikciler', `<div class="pagehead"><div><h1>Tedarikçiler</h1><p class="lede">Firma, iletişim ve alınan parçalar. Kara listedekiler kırmızı.${ed ? ' Sitelerin giriş bilgileri "Site hesapları"nda.' : ''}</p></div><div style="display:flex;gap:8px">${ed ? '<a class="btn" href="#/tedarikciler/hesaplar">Site hesapları</a><a class="btn primary" href="#/tedarikciler/yeni">Yeni tedarikçi</a>' : ''}</div></div>
  <div class="toolbar"><div class="seg wrap" id="tgrp">${[['', 'Hepsi'], ...Object.entries(SUP_GRP), ['_', 'Grupsuz']].filter(([k]) => k !== '_' || all.some(s => !s.grp)).map(([k, v]) => `<button data-g="${k}" class="${st.grp === k ? 'on' : ''}">${v} <span class="sub">${k === '' ? all.length : all.filter(s => (s.grp || '_') === k).length}</span></button>`).join('')}</div></div>
  <div class="toolbar"><input type="search" id="tq" placeholder="Ara: firma, kişi, parça, site…"><select id="tap" aria-label="Onay durumu"><option value="">Onay: hepsi</option>${Object.entries(SUP_APP).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}<option value="ok">Tanımlı (onaylı + şartlı)</option><option value="_">Değerlendirilmedi</option></select><select id="ttp" aria-label="Tedarik türü"><option value="">Tedarik türü: hepsi</option>${Object.entries(SUP_TYPE).map(([k, v]) => `<option value="${k}">${v} (${all.filter(s => s.sup_type === k).length})</option>`).join('')}<option value="_">Seçilmemiş</option></select><select id="tcf" aria-label="Kalite belgesi"><option value="">Belge: hepsi</option>${Object.entries(SUP_CERT).map(([k, l]) => `<option value="${k}">${l} (${all.filter(s => (s.cert_tags || []).includes(k)).length})</option>`).join('')}</select></div><div class="tablewrap" id="ttbl"></div>`);
  const nAcc = sid => ACC.filter(a => a.supplier_id === sid).length;
  const draw = () => { const ql = (q('#tq').value || '').trim().toLocaleLowerCase('tr');
    const ap = q('#tap').value, tp = q('#ttp').value, cf = q('#tcf').value;
    const r = all.filter(s => (!st.grp || (s.grp || '_') === st.grp) && (!ap || (ap === 'ok' ? ['onayli', 'sartli'].includes(s.approval) : (s.approval || '_') === ap)) && (!tp || (s.sup_type || '_') === tp) && (!cf || (s.cert_tags || []).includes(cf)) && (!ql || [s.name, s.contacts, s.parts, s.products, s.emails, s.websites, s.notes].join(' ').toLocaleLowerCase('tr').includes(ql)));
    q('#ttbl').innerHTML = r.length ? `<table><thead><tr><th class="nosort">Firma</th><th class="nosort">İletişim</th><th class="nosort">Alınan parçalar</th><th class="nosort">E-posta / web</th>${ed ? '<th class="nosort">Hesap</th>' : ''}</tr></thead><tbody>${[...Object.keys(SUP_GRP), '_'].map(gk => { const rs = r.filter(s => (s.grp || '_') === gk); return rs.length ? `<tr class="secrow"><td colspan="${ed ? 5 : 4}">${gk === '_' ? 'Grupsuz' : SUP_GRP[gk]} <span class="sub">${rs.length}</span></td></tr>` + rs.map(s => `<tr data-sid="${s.id}"><td><b style="font-weight:600" class="${s.blacklisted ? 'late-txt' : ''}">${esc(s.name)}</b>${s.kind === 'kargo' ? ' <span class="sub">kargo</span>' : ''}${s.sup_type ? ` <span class="sub">${SUP_TYPE[s.sup_type]}</span>` : ''} ${supAppPill(s.approval)}${supRiskPill(s)}${s.score != null ? ` <span class="sub">${fmtQ(s.score)} puan</span>` : ''}${(s.cert_tags || []).length ? `<div class="sub">${s.cert_tags.map(k => SUP_CERT[k] || esc(k)).join(' · ')}</div>` : ''}${karneTxt(KR[s.id]) ? `<div class="sub">Karne: ${karneTxt(KR[s.id])}</div>` : ''}${s.blacklisted ? `<div class="sub late-txt">Kara liste: ${esc(s.blacklist_reason || '')}</div>` : ''}</td><td class="sub">${esc(s.contacts || '')}</td><td>${esc(s.parts || '')}${s.products ? `<div class="sub">${esc(s.products)}</div>` : ''}</td><td class="sub">${esc([s.emails, s.websites].filter(Boolean).join(' · '))}</td>${ed ? `<td class="sub">${nAcc(s.id) ? '🔑 ' + nAcc(s.id) : ''}</td>` : ''}</tr>`).join('') : ''; }).join('')}</tbody><tfoot><tr class="tfoot"><td colspan="${ed ? 5 : 4}">${r.length} firma</td></tr></tfoot></table>` : '<div class="empty">Kayıt yok.</div>';
    rowNav('#ttbl tr[data-sid]', 'sid', 'tedarikciler'); };
  let KR = {};
  draw(); q('#tq').oninput = draw; q('#tap').onchange = q('#ttp').onchange = q('#tcf').onchange = draw;
  supKarne().then(K => { KR = K; q('#ttbl') && draw(); });
  qa('#tgrp button').forEach(b => b.onclick = () => { st.grp = b.dataset.g; qa('#tgrp button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
}

// ==== Tedarikçi karnesi ====
// Ağırlıklı tek puan yok (ağırlıklar Kalite'nin kararı); ölçütler ayrı gösterilir. Termin alanı 16.11'den önce yoktu, eski teslimler zamanında oranına girmez.
async function supKarne(){
  if (S._karne && Date.now() - S._karne.at < 120e3) return S._karne.K;
  const since = addDays(today(), -365), get = p => p.then(r => r.data || [], () => []);
  const [P, I, N] = await Promise.all([fetchAll(() => sb.from('purchases').select('supplier_id,expected_at,purchased_at').eq('status', 'alindi').not('supplier_id', 'is', null).not('expected_at', 'is', null).gte('purchased_at', since).order('id')).then(r => r.data || []),
    get(sb.from('purchase_inspections').select('supplier_id,result').is('voided_at', null).gte('inspected_at', since)),
    get(sb.from('ncr').select('source_id').eq('source_kind', 'purchase').gte('opened_at', since))]);
  const NP = N.length ? await get(sb.from('purchases').select('id,supplier_id').in('id', [...new Set(N.map(n => n.source_id))])) : [];
  const K = {}, k = id => K[id] = K[id] || { m:0, k:0, gec:0, sar:0, kal:0, ncr:0 };
  P.forEach(p => { const x = k(p.supplier_id); x.m++; if (p.purchased_at <= p.expected_at) x.k++; });
  I.forEach(i => { if (!i.supplier_id) return; const x = k(i.supplier_id); if (i.result === 'gecti') x.gec++; else if (i.result === 'sartli') x.sar++; else if (i.result === 'kaldi') x.kal++; });
  N.forEach(n => { const p = NP.find(x => x.id === n.source_id); if (p && p.supplier_id) k(p.supplier_id).ncr++; });
  S._karne = { at:Date.now(), K }; return K;
}
const karneTxt = k => !k ? '' : [k.m ? `%${Math.round(100 * k.k / k.m)} zamanında` : '', k.kal ? `${k.kal} red` : '', k.ncr ? `${k.ncr} uygunsuzluk` : ''].filter(Boolean).join(' · ');

function viewAccounts(sups, ACC){
  if (!canPurchase()) return shell('tedarikciler-hesap', '<h1>Erişim yok</h1><p class="lede">Site hesaplarını Satın alma, Depo / Stok, Üretim, Sipariş ve Yönetici rolleri görür.</p>');
  const st = tdState, supN = id => (sups.find(s => s.id === id) || {}).name || '';
  shell('tedarikciler-hesap', `<p><a href="#/tedarikciler">← Tedarikçiler</a></p><div class="pagehead"><div><h1>Site hesapları</h1><p class="lede">Alışveriş yapılan sitelerin, kargo ve diğer hizmetlerin giriş bilgileri. Şifreler gizli gelir; "göster" ya da "kopyala" ile kullanın. Yalnızca Satın alma, Depo / Stok, Üretim, Sipariş ve Yönetici görür.</p></div><button class="btn primary" id="accadd">Yeni hesap</button></div>
  <div id="accbox"></div>
  <div class="toolbar"><div class="seg" id="akind">${[['', 'Hepsi'], ...Object.entries(ACC_KIND).map(([k, v]) => [k, v.split(' (')[0]])].map(([k, v]) => `<button data-k="${k}" class="${st.acc === k ? 'on' : ''}">${v} <span class="sub">${k ? ACC.filter(a => a.kind === k).length : ACC.length}</span></button>`).join('')}</div>
    <input type="search" id="aq" placeholder="Ara: site, kullanıcı, not…"></div><div class="tablewrap" id="atbl"></div>`);
  const box = q('#accbox'), open = a => { box.innerHTML = accForm(a, sups); bindAccForm(box, a, () => viewSuppliers('hesaplar')); box.scrollIntoView({ block:'nearest' }); };
  const draw = () => { const ql = (q('#aq').value || '').trim().toLocaleLowerCase('tr');
    const r = ACC.filter(a => (!st.acc || a.kind === st.acc) && (!ql || [a.name, a.url, a.username, a.note, a.phone, supN(a.supplier_id)].join(' ').toLocaleLowerCase('tr').includes(ql)));
    q('#atbl').innerHTML = r.length ? `<table><thead><tr><th class="nosort">Site</th><th class="nosort">Kullanıcı</th><th class="nosort">Şifre</th><th class="nosort">Firma</th><th class="nosort">Telefon / not</th><th class="nosort"></th></tr></thead><tbody>${r.map(a => `<tr data-aid="${a.id}" style="cursor:default">${accCells(a)}<td>${a.supplier_id ? `<a href="#/tedarikciler/${a.supplier_id}">${esc(supN(a.supplier_id))}</a>` : `<span class="sub">${ACC_KIND[a.kind] ? ACC_KIND[a.kind].split(' (')[0] : ''}</span>`}</td><td class="sub">${esc([a.phone, a.note].filter(Boolean).join(' · '))}</td><td><button class="btn sm aedit">Düzenle</button></td></tr>`).join('')}</tbody><tfoot><tr class="tfoot"><td colspan="6">${r.length} hesap</td></tr></tfoot></table>` : '<div class="empty">Kayıt yok.</div>';
    bindAccCells(q('#atbl')); qa('#atbl .aedit').forEach(b => b.onclick = () => open(ACC.find(a => a.id === +b.closest('tr').dataset.aid))); };
  draw(); q('#aq').oninput = draw;
  q('#accadd').onclick = () => open({ kind:'tedarikci' });
  qa('#akind button').forEach(b => b.onclick = () => { st.acc = b.dataset.k; qa('#akind button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
}

// ---------------------------------------------------------------- AYLIK ALIM RAPORU
const prState = { year:'', month:'', mode:'' };
function viewPurchaseReport(){ return canInv() && prState.mode !== 'talep' ? viewInvoiceReport() : viewPurchaseItemReport(); }
const repTabs = on => canInv() ? `<div class="seg" id="prmode" style="margin-bottom:12px"><button type="button" data-md="fatura" class="${on === 'fatura' ? 'on' : ''}">Faturalara göre (muhasebe)</button><button type="button" data-md="talep" class="${on === 'talep' ? 'on' : ''}">Alım taleplerine göre (ürün / proje dağılımı)</button></div>` : '';
const bindRepTabs = () => qa('#prmode button').forEach(b => b.onclick = () => { prState.mode = b.dataset.md; viewPurchaseReport(); });
async function viewPurchaseItemReport(){
  await loadStock();
  const { data, error } = await fetchAll(() => sb.from('purchases').select('id,kind,unit,status,item_name,qty,total,currency,purchased_at,requested_at,supplier_id,supplier_text,bom_id,project,urgency').eq('status', 'alindi').order('id'));
  const P = (error ? [] : data || []).filter(p => p.kind !== 'kontrol').map(p => ({ ...p, d:(p.purchased_at && (!p.requested_at || p.purchased_at >= p.requested_at) ? p.purchased_at : p.requested_at || p.purchased_at || '') })).filter(p => p.d);
  const years = [...new Set(P.map(p => p.d.slice(0, 4)))].sort().reverse(), st = prState;
  if (!st.year || !years.includes(st.year)) st.year = years.includes(String(new Date().getFullYear())) ? String(new Date().getFullYear()) : years[0] || String(new Date().getFullYear());
  const Y = P.filter(p => p.d.startsWith(st.year)), sumT = a => a.reduce((x, p) => x + ((p.currency || 'TRY') === 'TRY' ? +p.total || 0 : 0), 0); // yalnız ₺ (tek sayı gereken yerler)
  const byM = MONTHS.map((_, i) => Y.filter(p => +p.d.slice(5, 7) === i + 1)), mVal = byM.map(sumT), mMax = Math.max(1, ...mVal);
  const units = [...PUR_UNIT, 'Diğer'], unitOf = p => PUR_UNIT.includes(p.unit) ? p.unit : 'Diğer';
  const nowY = String(new Date().getFullYear()), nM = st.year === nowY ? new Date().getMonth() + 1 : 12;
  const prev = P.filter(p => p.d.startsWith(String(+st.year - 1)) && +p.d.slice(5, 7) <= nM);
  const R = st.month ? byM[+st.month - 1] : Y, per = st.month ? MONTHS_LONG[+st.month - 1] + ' ' + st.year : st.year;
  const bomName = id => (S.boms.find(b => b.id === id) || {}).name;
  const grp = (a, key) => { const m = new Map(); a.forEach(p => { const k = key(p) || '—'; const o = m.get(k) || { n:0, t:0, a:[] }; o.n++; o.a.push(p); if ((p.currency || 'TRY') === 'TRY') o.t += +p.total || 0; m.set(k, o); }); return [...m].sort((x, y) => y[1].t - x[1].t); };
  const tbl = (head, rows, tot) => rows.length ? `<table><thead><tr>${head.map((h, i) => `<th class="nosort${i ? ' num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr style="cursor:default">${r.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody>${tot ? `<tfoot><tr class="tfoot">${tot.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr></tfoot>` : ''}</table>` : '<div class="empty">Kayıt yok.</div>';
  const top = Math.max(...mVal), topI = mVal.indexOf(top);
  shell('alim-rapor', `${repTabs('talep')}<div class="pagehead"><div><h1>Aylık alım raporu</h1><p class="lede">"Teslim alındı" durumundaki alım talepleri (kalem bazında), alım tarihine göre (alım tarihi yoksa ya da talepten önceyse talep tarihine göre). Tutarlar KDV dahil, para birimine göre ayrı (kur çevrilmez).</p></div><button class="btn" id="pcsv">CSV indir</button></div>
  <div class="toolbar"><label class="f" style="width:120px">Yıl<select id="pry">${years.map(y => `<option ${y === st.year ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
    <label class="f" style="width:150px">Ay<select id="prm"><option value="">Tüm yıl</option>${MONTHS_LONG.map((m, i) => `<option value="${i + 1}" ${+st.month === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div>
  <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    <div class="kpi"><div class="l">${st.year} toplam alım</div><div class="v" style="font-size:18px">${sumPur(Y)}</div><div class="d">${Y.length} kalem</div></div>
    <div class="kpi"><div class="l">Aylık ortalama (yalnız ₺)</div><div class="v">${fmtTRY(sumT(Y) / nM)}</div><div class="d">${nM} ay üzerinden</div></div>
    <div class="kpi"><div class="l">En yüksek ay (yalnız ₺)</div><div class="v">${top ? fmtTRY(top) : '—'}</div><div class="d">${top ? MONTHS_LONG[topI] : ''}</div></div>
    <div class="kpi"><div class="l">Geçen yılın aynı dönemi (yalnız ₺)</div><div class="v">${fmtTRY(sumT(prev))}</div><div class="d">${+st.year - 1} · ${nM < 12 ? 'Oca–' + MONTHS[nM - 1] : 'tüm yıl'}${sumT(prev) ? ` · ${sumT(Y) >= sumT(prev) ? '+' : ''}${Math.round((sumT(Y) / sumT(prev) - 1) * 100)}%` : ''}</div></div></div>
  <section class="panel"><h2>${st.year} aylık alım tutarı (yalnız ₺)</h2><p class="note" style="margin-top:-6px">Bir aya tıklayınca aşağıdaki dağılımlar o aya göre gösterilir.</p>
    <div class="bars" style="height:200px">${mVal.map((v, i) => `<button class="m" data-m="${i + 1}" style="border:0;background:${+st.month === i + 1 ? 'var(--brand-soft)' : 'none'};cursor:pointer;border-radius:4px;padding:2px 0" title="${MONTHS_LONG[i]}: ${byM[i].length} kalem, ${fmtTRY(v)}" aria-label="${MONTHS_LONG[i]}: ${fmtTRY(v)}"><span style="font-size:11px;color:var(--muted)">${v ? Math.round(v / 1000) + 'K' : ''}</span><div class="pair"><div class="b" style="height:${v / mMax * 100}%;width:60%;max-width:28px"></div></div><div class="lbl">${MONTHS[i]}</div></button>`).join('')}</div></section>
  <section class="mt"><h2>Aylara ve birime göre — ${st.year}</h2><div class="tablewrap">${tbl(['Ay', ...units, 'Toplam', 'Kalem'],
    byM.map((a, i) => [`<a href="#" data-m2="${i + 1}">${MONTHS_LONG[i]}</a>`, ...units.map(u => { const t = sumPur(a.filter(p => unitOf(p) === u)); return t === '—' ? '' : t; }), `<b>${sumPur(a) === '—' ? '' : sumPur(a)}</b>`, a.length || '']),
    ['Toplam', ...units.map(u => sumPur(Y.filter(p => unitOf(p) === u))), `<b>${sumPur(Y)}</b>`, Y.length])}</div></section>
  <div class="grid g2 mt"><section class="panel"><h2>Ürün / projeye göre — ${per} (sıralama yalnız ₺)</h2><div class="tablewrap">${tbl(['Ürün / proje', 'Kalem', 'Tutar'], grp(R, p => bomName(p.bom_id) || (p.project ? 'Diğer: ' + p.project.slice(0, 40) : 'Belirtilmemiş')).slice(0, 25).map(([k, o]) => [esc(k), o.n, sumPur(o.a)]))}</div>
      <p class="note">Ürün / proje, alım talebindeki "İlgili ürün / proje" seçiminden gelir. Eski kayıtlarda proje yazısından otomatik eşleştirildi.</p></section>
    <section class="panel"><h2>Tedarikçi grubuna göre — ${per} (sıralama yalnız ₺)</h2><div class="tablewrap">${tbl(['Grup', 'Kalem', 'Tutar'], grp(R, p => { const s = (S.suppliers || []).find(x => x.id === p.supplier_id); return s ? SUP_GRP[s.grp] || 'Grupsuz' : 'Tedarikçi seçilmemiş'; }).map(([k, o]) => [esc(k), o.n, sumPur(o.a)]))}</div>
      <h2 class="mt">Tedarikçiye göre — ${per} (sıralama yalnız ₺)</h2><div class="tablewrap">${tbl(['Tedarikçi', 'Kalem', 'Tutar'], grp(R, p => supName(p.supplier_id) || p.supplier_text).slice(0, 25).map(([k, o]) => [esc(k), o.n, sumPur(o.a)]))}</div></section></div>
  <section class="mt"><h2>En yüksek tutarlı alımlar (yalnız ₺) — ${per}</h2><div class="tablewrap">${tbl(['Ürün / iş', 'Tarih', 'Adet', 'Tutar'], R.filter(p => (p.currency || 'TRY') === 'TRY').sort((a, b) => (+b.total || 0) - (+a.total || 0)).slice(0, 20).map(p => [`<a href="#/alimlar/${p.id}">${esc(p.item_name)}</a>${p.project ? `<div class="sub">${esc(p.project)}</div>` : ''}`, fmtD(p.d), p.qty == null ? '—' : fmtQ(p.qty), fmtTRY(p.total)]))}</div></section>`);
  bindRepTabs();
  q('#pry').onchange = e => { st.year = e.target.value; st.month = ''; viewPurchaseReport(); };
  q('#prm').onchange = e => { st.month = e.target.value; viewPurchaseReport(); };
  qa('.bars [data-m], [data-m2]').forEach(b => b.onclick = e => { e.preventDefault(); const m = b.dataset.m || b.dataset.m2; st.month = +st.month === +m ? '' : m; viewPurchaseReport(); });
  q('#pcsv').onclick = () => { const cur = [...new Set(R.map(p => p.currency || 'TRY'))].sort(), head = ['Tarih', 'Ürün / iş', 'Birim', 'Ürün / proje', 'Proje notu', 'Tedarikçi', 'Adet', ...cur.map(c => 'Tutar (' + c + ')')];
    const lines = [head, ...R.map(p => [p.d, p.item_name, p.unit || '', bomName(p.bom_id) || '', p.project || '', supName(p.supplier_id) || p.supplier_text || '', p.qty ?? '', ...cur.map(c => (p.currency || 'TRY') === c ? p.total ?? '' : '')])]
      .map(r => r.map(c => `"${csvSafe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines], { type:'text/csv;charset=utf-8' })); a.download = `alimlar-${st.year}${st.month ? '-' + String(st.month).padStart(2, '0') : ''}.csv`; a.click(); };
}

// ---------------------------------------------------------------- FATURALAR (muhasebenin "Alımların Raporu" Excel'inin karşılığı)
// Her satır bir fatura: muhasebe ayı (period), tarih, faturadaki unvan, genel toplam (KDV dahil, TL), fatura no, açıklama.
// Aylık toplam = faturalar − iade faturaları (Excel'deki SUM − iade satırı). Alım talepleri faturaya bağlanabilir.
const canInv = () => can('admin', 'muhasebe', 'purchasing');
const canInvEdit = () => can('admin', 'muhasebe');
const invNet = i => (i.is_return ? -1 : 1) * (+i.total_try || 0);
const fmtTL2 = n => n == null || n === '' || isNaN(n) ? '—' : (+n).toLocaleString('tr-TR', { minimumFractionDigits:2, maximumFractionDigits:2 }) + ' ₺';
const FILE_KIND = { proforma:'Proforma', fatura:'Fatura', irsaliye:'İrsaliye', diger:'Diğer' };
const monName = per => MONTHS_LONG[+per.slice(5, 7) - 1] + ' ' + per.slice(0, 4);

async function openAlimFile(path, bucket = 'alim'){
  const w = window.open('', '_blank');
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 300);
  if (error || !data) { w && w.close(); return toast('Dosya açılamadı: ' + (error ? error.message : ''), true); }
  if (w) w.location = data.signedUrl; else location.href = data.signedUrl;
}
// dosyayı depoya koyar, kaydını yazar; kayıt yazılamazsa depodaki dosya geri silinir
async function putFile(file, B, TB, prefix, row){
  const fl = await shrinkReceipt(file);
  if (fl.size > 10e6) throw new Error('Dosya 10 MB\'tan büyük; daha küçük bir PDF ya da fotoğraf seçin.');
  const safe = (fl.name || 'dosya').normalize('NFKD').replace(/[^\w.-]+/g, '_').replace(/^\.+/, '').slice(-80) || 'dosya';
  const path = `${prefix}/${Date.now()}${Math.random().toString(36).slice(2, 6)}-${safe}`;
  const { error: ue } = await sb.storage.from(B).upload(path, fl, { contentType:fl.type || 'application/octet-stream', upsert:false });
  if (ue) throw new Error('Dosya yüklenemedi: ' + ue.message);
  const { error } = await sb.from(TB).insert({ ...row, path, name:file.name.slice(0, 200), size_bytes:fl.size });
  if (error) { sb.storage.from(B).remove([path]).catch(() => {}); throw error; }
}
const canPo = () => can('sales', 'orders', 'muhasebe', 'admin'), canPoAdd = () => can('sales', 'orders', 'admin');
const REC = { bucket:'belge', table:'record_files' };
// Belge listesi + yükleme (alım: p/<id>, fatura: f/<id>; checklist: o.bucket 'uretim', o.table checklist_files, c/<id>)
function fileList(box, files, o){
  if (!box) return;
  const K = o.kinds || FILE_KIND, B = o.bucket || 'alim', TB = o.table || 'purchase_files';
  box.innerHTML = `${files.length ? `<ul class="flist">${files.map(f => `<li><button type="button" class="linkbtn flink" data-fo="${esc(f.path)}">📎 ${esc(f.name || 'dosya')}</button> <span class="chip">${K[f.kind] || f.kind}</span>
      <div class="sub">${esc(f.uploaded_by_name || '')} · ${fmtDT(f.created_at)}${o.canDel(f) ? ` · <button type="button" class="linkbtn" data-fd="${f.id}">sil</button>` : ''}</div></li>`).join('')}</ul>` : `<p class="sub" style="margin:0">${o.empty || 'Henüz belge yok.'}</p>`}
    ${o.canAdd ? `<div class="fup"><select aria-label="Belge türü" ${Object.keys(K).length < 2 ? 'hidden' : ''}>${Object.entries(K).map(([k, l]) => `<option value="${k}" ${k === o.kind ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label class="btn sm">Dosya seç (PDF / foto)<input type="file" accept="application/pdf,image/*" hidden></label></div><p class="note" style="margin:4px 0 0">En fazla 10 MB. Telefondan fotoğraf çekebilirsiniz.</p>` : ''}`;
  qa('[data-fo]', box).forEach(b => b.onclick = () => openAlimFile(b.dataset.fo, B));
  qa('[data-fd]', box).forEach(b => b.onclick = async () => { if (!confirmTwice(b, 'emin misin? tekrar bas')) return;
    const f = files.find(x => x.id === +b.dataset.fd);
    const { error } = await sb.from(TB).delete().eq('id', f.id); if (error) return toast(dbErr(error), true);
    sb.storage.from(B).remove([f.path]).catch(() => {}); toast('Belge silindi'); o.reload(); });
  const inp = q('.fup input[type=file]', box);
  inp && (inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    const lab = inp.closest('label'), kind = q('.fup select', box).value; lab.classList.add('busy');
    try { await putFile(file, B, TB, o.prefix, { ...o.link, kind }); toast('Belge eklendi'); o.reload(); }
    catch (x) { lab.classList.remove('busy'); toast(dbErr(x), true); }
  });
}

async function viewInvoiceReport(){
  shell('alim-rapor', `${repTabs('fatura')}<div class="empty">Yükleniyor…</div>`);
  const [r1, r2, r3] = await Promise.all([
    fetchAll(() => sb.from('purchase_invoices').select('*').order('period').order('inv_date').order('id')),
    fetchAll(() => sb.from('purchases').select('id,invoice_id').not('invoice_id', 'is', null)),
    fetchAll(() => sb.from('purchase_files').select('invoice_id').not('invoice_id', 'is', null))]);
  if (r1.error) return shell('alim-rapor', `${repTabs('fatura')}<h1>Aylık alım raporu</h1><div class="banner">${esc(dbErr(r1.error))}</div>`);
  const I = r1.data || [], st = prState, nowY = String(new Date().getFullYear());
  const cnt = (a, k) => a.reduce((m, x) => (x[k] && (m[x[k]] = (m[x[k]] || 0) + 1), m), {});
  const nLink = cnt(r2.data || [], 'invoice_id'), nFile = cnt(r3.data || [], 'invoice_id');
  const dupNo = cnt(I.filter(i => i.invoice_no), 'invoice_no');
  const years = [...new Set(I.map(i => i.period.slice(0, 4)))].sort().reverse();
  if (!st.year || !years.includes(st.year)) st.year = years.includes(nowY) ? nowY : years[0] || nowY;
  const Y = I.filter(i => i.period.startsWith(st.year)), net = a => a.reduce((x, i) => x + invNet(i), 0);
  const byM = MONTHS.map((_, k) => Y.filter(i => +i.period.slice(5, 7) === k + 1)), mVal = byM.map(net), mMax = Math.max(1, ...mVal);
  if (st.month === '' || st.month == null) { const last = byM.map((a, k) => a.length ? k + 1 : 0).filter(Boolean).pop(); st.month = last ? String(last) : ''; }
  const nM = st.year === nowY ? new Date().getMonth() + 1 : 12;
  const prev = I.filter(i => i.period.startsWith(String(+st.year - 1)) && +i.period.slice(5, 7) <= nM);
  const top = Math.max(...mVal), topI = mVal.indexOf(top), allY = [...years].sort();
  const M = st.month ? [...byM[+st.month - 1]].sort((a, b) => (a.is_return - b.is_return) || (a.inv_date || '').localeCompare(b.inv_date || '') || a.id - b.id) : [];
  const per = st.month ? MONTHS_LONG[+st.month - 1] + ' ' + st.year : '';
  const grp = new Map(); M.filter(i => !i.is_return).forEach(i => { const k = i.supplier_name || supName(i.supplier_id) || '—'; const o = grp.get(k) || { n:0, t:0 }; o.n++; o.t += +i.total_try || 0; grp.set(k, o); });
  const mTot = M.filter(i => !i.is_return).reduce((x, i) => x + (+i.total_try || 0), 0), mRet = M.filter(i => i.is_return).reduce((x, i) => x + (+i.total_try || 0), 0);
  const ymKey = st.year + '-' + String(st.month || 1).padStart(2, '0');
  shell('alim-rapor', `${repTabs('fatura')}<div class="pagehead"><div><h1>Aylık alım raporu</h1><p class="lede">Muhasebenin fatura listesi: her ay o aya işlenen faturaların genel toplamı (KDV dahil, TL), iade faturaları düşülerek. Bir aya tıklayınca o ay neyi nereden aldığımız görünür.</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="ixlsx">Excel indir (${st.year})</button>${canInvEdit() ? `<a class="btn primary" href="#/fatura-yeni?ay=${ymKey}">Fatura ekle</a>` : ''}</div></div>
  <div class="toolbar"><label class="f" style="width:120px">Yıl<select id="iry">${(years.length ? years : [nowY]).map(y => `<option ${y === st.year ? 'selected' : ''}>${y}</option>`).join('')}</select></label></div>
  ${I.length ? '' : `<div class="banner">Henüz fatura kaydı yok.${canInvEdit() ? ' <a href="#/fatura-yeni">İlk faturayı ekle</a>' : ''}</div>`}
  <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    <div class="kpi"><div class="l">${st.year} toplam alım</div><div class="v">${fmtTRY(net(Y))}</div><div class="d">${Y.filter(i => !i.is_return).length} fatura${Y.some(i => i.is_return) ? ` · ${Y.filter(i => i.is_return).length} iade` : ''}</div></div>
    <div class="kpi"><div class="l">Aylık ortalama</div><div class="v">${fmtTRY(net(Y) / nM)}</div><div class="d">${nM} ay üzerinden</div></div>
    <div class="kpi"><div class="l">En yüksek ay</div><div class="v">${top ? fmtTRY(top) : '—'}</div><div class="d">${top ? MONTHS_LONG[topI] : ''}</div></div>
    <div class="kpi"><div class="l">Geçen yılın aynı dönemi</div><div class="v">${fmtTRY(net(prev))}</div><div class="d">${+st.year - 1} · ${nM < 12 ? 'Oca–' + MONTHS[nM - 1] : 'tüm yıl'}${net(prev) ? ` · ${net(Y) >= net(prev) ? '+' : ''}${Math.round((net(Y) / net(prev) - 1) * 100)}%` : ''}</div></div></div>
  <section class="panel"><h2>${st.year} aylık alım tutarı</h2>
    <div class="bars" style="height:200px">${mVal.map((v, k) => `<button class="m" data-m="${k + 1}" style="border:0;background:${+st.month === k + 1 ? 'var(--brand-soft)' : 'none'};cursor:pointer;border-radius:4px;padding:2px 0" title="${MONTHS_LONG[k]}: ${byM[k].length} fatura, ${fmtTRY(v)}" aria-label="${MONTHS_LONG[k]}: ${fmtTRY(v)}"><span style="font-size:11px;color:var(--muted)">${v ? Math.round(v / 1000) + 'K' : ''}</span><div class="pair"><div class="b" style="height:${Math.max(0, v) / mMax * 100}%;width:60%;max-width:28px"></div></div><div class="lbl">${MONTHS[k]}</div></button>`).join('')}</div></section>
  ${st.month ? `<section class="mt" id="imon"><div class="pagehead" style="margin-bottom:8px"><h2 style="margin:0">${per} faturaları</h2><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" id="icsv">CSV indir</button>${canInvEdit() ? `<a class="btn sm primary" href="#/fatura-yeni?ay=${ymKey}">${per} için fatura ekle</a>` : ''}</div></div>
    <div class="tablewrap">${M.length ? `<table><thead><tr><th class="nosort">Tarih</th><th class="nosort">Tedarikçi</th><th class="nosort num">Genel toplam (TL)</th><th class="nosort">Fiş / fatura no</th><th class="nosort">Açıklama</th><th class="nosort num" title="Bu faturaya bağlı alım talepleri">Kalem</th></tr></thead><tbody>
      ${M.map(i => `<tr data-inv="${i.id}" class="${i.is_return ? 'ret' : ''}"><td style="white-space:nowrap">${fmtD(i.inv_date)}</td><td>${i.is_return ? '<span class="pill pu-reddedildi">İade</span> ' : ''}${esc(i.supplier_name || supName(i.supplier_id) || '')}</td>
        <td class="num">${i.is_return ? '−' : ''}${fmtTL2(i.total_try)}</td><td style="white-space:nowrap">${esc(i.invoice_no || '')}${i.invoice_no && dupNo[i.invoice_no] > 1 ? ' <span class="chip dupchip" title="Aynı fatura numarası başka bir satırda da var">2 kez</span>' : ''}${nFile[i.id] ? ' 📎' : ''}</td>
        <td>${esc(i.description || '')}${i.note ? `<div class="sub">${esc(i.note)}</div>` : ''}</td><td class="num">${nLink[i.id] || ''}</td></tr>`).join('')}</tbody>
      <tfoot><tr class="tfoot"><td colspan="2">${M.filter(i => !i.is_return).length} fatura</td><td class="num">${fmtTL2(mTot)}</td><td colspan="3"></td></tr>
      ${mRet ? `<tr class="tfoot"><td colspan="2">İade</td><td class="num">−${fmtTL2(mRet)}</td><td colspan="3"></td></tr><tr class="tfoot"><td colspan="2"><b>Net</b></td><td class="num"><b>${fmtTL2(mTot - mRet)}</b></td><td colspan="3"></td></tr>` : ''}</tfoot></table>` : '<div class="empty">Bu ay için fatura yok.</div>'}</div></section>
  ${grp.size ? `<section class="panel mt"><h2>Tedarikçiye göre — ${per}</h2><div class="tablewrap"><table><thead><tr><th class="nosort">Tedarikçi</th><th class="nosort num">Fatura</th><th class="nosort num">Tutar</th></tr></thead><tbody>
    ${[...grp].sort((a, b) => b[1].t - a[1].t).map(([k, o]) => `<tr style="cursor:default"><td>${esc(k)}</td><td class="num">${o.n}</td><td class="num">${fmtTRY(o.t)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}` : ''}
  <section class="mt"><h2>Özet (cari hesap) — yıllara göre</h2><div class="tablewrap"><table><thead><tr><th class="nosort">Ay</th>${allY.map(y => `<th class="nosort num">${y}</th>`).join('')}</tr></thead><tbody>
    ${MONTHS_LONG.map((m, k) => `<tr style="cursor:default"><td>${m}</td>${allY.map(y => { const a = I.filter(i => i.period.startsWith(y + '-' + String(k + 1).padStart(2, '0'))); return `<td class="num">${a.length ? `<a href="#" data-ym="${y}|${k + 1}">${fmtTL2(net(a))}</a>` : ''}</td>`; }).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr class="tfoot"><td>Toplam</td>${allY.map(y => `<td class="num"><b>${fmtTL2(net(I.filter(i => i.period.startsWith(y))))}</b></td>`).join('')}</tr></tfoot></table></div></section>`);
  bindRepTabs();
  q('#iry').onchange = e => { st.year = e.target.value; st.month = ''; viewPurchaseReport(); };
  qa('.bars [data-m]').forEach(b => b.onclick = e => { e.preventDefault(); st.month = b.dataset.m; viewPurchaseReport(); setTimeout(() => q('#imon') && q('#imon').scrollIntoView({ block:'start' }), 50); });
  qa('[data-ym]').forEach(a => a.onclick = e => { e.preventDefault(); const [y, m] = a.dataset.ym.split('|'); st.year = y; st.month = m; viewPurchaseReport(); setTimeout(() => q('#imon') && q('#imon').scrollIntoView({ block:'start' }), 50); });
  rowNav('tr[data-inv]', 'inv', 'fatura');
  q('#icsv') && (q('#icsv').onclick = () => {
    const rows = [['Tarih', 'Tedarikçi', 'Genel Toplam (TL)', 'Fiş/Fatura No', 'Açıklama'], ...M.filter(i => !i.is_return).map(i => [fmtD(i.inv_date), i.supplier_name || supName(i.supplier_id) || '', String(i.total_try).replace('.', ','), i.invoice_no || '', i.description || '']),
      ['', 'Toplam', String(Math.round(mTot * 100) / 100).replace('.', ','), '', ''], ...M.filter(i => i.is_return).map(i => ['', 'İade', String(i.total_try).replace('.', ','), i.description || '', '']),
      ...(mRet ? [['', 'Net', String(Math.round((mTot - mRet) * 100) / 100).replace('.', ','), '', '']] : [])];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(c => `"${csvSafe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n')], { type:'text/csv;charset=utf-8' }));
    a.download = `alimlar-faturalar-${ymKey}.csv`; a.click(); });
  q('#ixlsx').onclick = () => exportInvXlsx(I, st.year);
}

// Muhasebenin Excel düzeni: her ay bir sayfa (Tarih, Tedarikçi, Genel Toplam, Fiş/Fatura No, Açıklama; altta toplam, iade, net) + Özet
let XLSX_P = null;
const loadXlsx = () => XLSX_P || (XLSX_P = new Promise((ok, no) => { if (window.XLSX) return ok(window.XLSX);
  const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = () => ok(window.XLSX); s.onerror = () => { XLSX_P = null; no(new Error('Excel kütüphanesi yüklenemedi')); }; document.head.appendChild(s); }));
async function exportInvXlsx(I, year){
  let X; try { X = await loadXlsx(); } catch (e) { return toast(e.message, true); }
  const wb = X.utils.book_new(), d = s => s ? { t:'n', v:(Date.parse(s + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 864e5, z:'dd.mm.yyyy' } : null, oz = [['Ay', 'Fatura', 'İade', 'Net (TL)']];
  for (let k = 1; k <= 12; k++) {
    const per = `${year}-${String(k).padStart(2, '0')}`, a = I.filter(i => i.period.startsWith(per));
    if (!a.length) continue;
    const f = a.filter(i => !i.is_return).sort((x, y) => (x.inv_date || '').localeCompare(y.inv_date || '') || x.id - y.id), r = a.filter(i => i.is_return);
    const aoa = [['Tarih', 'Tedarikçi', 'Genel Toplam (TL)', 'Fiş/Fatura No', 'Açıklama'], ...f.map(i => [d(i.inv_date), i.supplier_name || supName(i.supplier_id) || '', +i.total_try, i.invoice_no || '', i.description || ''])];
    const n = aoa.length; aoa.push([null, 'Toplam', { f:`SUM(C2:C${n})` }]);
    r.forEach(i => aoa.push([d(i.inv_date), 'İade', +i.total_try, i.description || '']));
    if (r.length) aoa.push([null, 'Net', { f:`C${n + 1}-SUM(C${n + 2}:C${n + 1 + r.length})` }]);
    const ws = X.utils.aoa_to_sheet(aoa.map(row => row.map(c => c && c.f ? { t:'n', f:c.f } : c)));
    ws['!cols'] = [{ wch:12 }, { wch:48 }, { wch:16 }, { wch:20 }, { wch:50 }];
    for (let rr = 2; rr <= aoa.length; rr++) { const c = ws['C' + rr]; if (c) c.z = '#,##0.00'; }
    X.utils.book_append_sheet(wb, ws, MONTHS_LONG[k - 1] + ' ' + year);
    const tf = f.reduce((x, i) => x + +i.total_try, 0), tr = r.reduce((x, i) => x + +i.total_try, 0);
    oz.push([MONTHS_LONG[k - 1], Math.round(tf * 100) / 100, Math.round(tr * 100) / 100, Math.round((tf - tr) * 100) / 100]);
  }
  if (oz.length === 1) return toast(year + ' için fatura yok', true);
  oz.push(['Toplam', ...[1, 2, 3].map(c => Math.round(oz.slice(1).reduce((x, r) => x + r[c], 0) * 100) / 100)]);
  const wo = X.utils.aoa_to_sheet(oz); wo['!cols'] = [{ wch:12 }, { wch:16 }, { wch:14 }, { wch:16 }];
  X.utils.book_append_sheet(wb, wo, 'Özet');
  X.writeFile(wb, `Alimlarin_Raporu_${year}.xlsx`);
}

async function viewInvoice(id){
  await loadStock();
  const ed = canInvEdit(), noteOnly = !ed && can('purchasing'), qp = new URLSearchParams(location.hash.split('?')[1] || '');
  shell('alim-rapor', `<div class="empty">Yükleniyor…</div>`);
  const iv = id ? (await sb.from('purchase_invoices').select('*').eq('id', id).maybeSingle()).data
    : { period:(/^\d{4}-\d{2}$/.test(qp.get('ay') || '') ? qp.get('ay') : today().slice(0, 7)) + '-01', inv_date:today(), is_return:false };
  if (!iv) return shell('alim-rapor', `<h1>Fatura bulunamadı</h1><p><a href="#/alim-rapor">Aylık alım raporuna dön</a></p>`);
  const [{ data: lk }, { data: dups }, { data: names }] = await Promise.all([
    id ? sb.from('purchases').select('id,item_name,qty,total,currency,status,purchased_at,requested_at,supplier_id,supplier_text,project').eq('invoice_id', id) : Promise.resolve({ data:[] }),
    id && iv.invoice_no ? sb.from('purchase_invoices').select('id,period,supplier_name,total_try').eq('invoice_no', iv.invoice_no) : Promise.resolve({ data:[] }),
    ed ? fetchAll(() => sb.from('purchase_invoices').select('supplier_name')) : Promise.resolve({ data:[] })]);
  const L = lk || [], D = (dups || []).filter(x => x.id !== id), sumL = L.reduce((x, p) => x + (p.currency === 'TRY' || !p.currency ? +p.total || 0 : 0), 0);
  const nm = [...new Set((names || []).map(x => x.supplier_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const v = k => esc(iv[k] ?? ''), back = `#/alim-rapor`;
  shell('alim-rapor', `<p><a href="${back}" id="ivback">← Aylık alım raporu</a></p>
  <div class="pagehead"><div><h1>${id ? esc(iv.supplier_name || 'Fatura') : 'Yeni fatura'}</h1><p class="lede">${id ? `${monName(iv.period)} raporunda · ${iv.is_return ? 'iade faturası' : 'fatura'}${iv.created_by_name ? ' · ekleyen ' + esc(iv.created_by_name) : ''}` : 'Muhasebenin aylık fatura listesine yeni satır.'}</p></div>
    ${id && ed ? '<button class="btn danger" id="ivdel">Sil</button>' : ''}</div>
  ${D.length ? `<div class="banner">Aynı fatura numarası başka satırda da var: ${D.map(x => `<a href="#/fatura/${x.id}">${monName(x.period)} · ${esc(x.supplier_name || '')} · ${fmtTL2(x.total_try)}</a>`).join(', ')}. Mükerrerse birini silin.</div>` : ''}
  <div class="grid sup-grid"><div><form id="ivf" class="fs" novalidate><fieldset ${ed || noteOnly ? '' : 'disabled'} class="plainfs">
    <div class="row"><label class="f">Muhasebe ayı <span class="hint">raporda bu ayda görünür</span><input type="month" name="period" value="${iv.period.slice(0, 7)}" required></label>
      <label class="f">Fatura tarihi<input type="date" name="inv_date" value="${v('inv_date')}" min="${MIN_DATE}"></label>
      <label class="f">Genel toplam (TL, KDV dahil)<input type="number" step="0.01" min="0" name="total_try" value="${v('total_try')}" required inputmode="decimal"></label></div>
    <div class="row r2"><label class="f">Tedarikçi (faturadaki unvan)<input name="supplier_name" list="ivnames" value="${v('supplier_name')}" maxlength="200" autocomplete="off"></label>
      <label class="f">Tedarikçi listesinde <span class="hint">isteğe bağlı</span><select name="supplier_id"><option value="">—</option>${S.suppliers.map(s => `<option value="${s.id}" ${iv.supplier_id === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label></div>
    <div class="row r2"><label class="f">Fiş / fatura no<input name="invoice_no" value="${v('invoice_no')}" maxlength="60" autocomplete="off"></label>
      <label class="f chk" style="align-self:end"><input type="checkbox" name="is_return" ${iv.is_return ? 'checked' : ''}> İade faturası <span class="hint">aylık toplamdan düşülür</span></label></div>
    <label class="f">Açıklama<input name="description" value="${v('description')}" maxlength="1000" placeholder="ör. Stewart elektronik parçaları"></label>
    <label class="f">Not<input name="note" value="${v('note')}" maxlength="1000"></label>
    ${ed ? `<p><button class="btn primary">${id ? 'Kaydet' : 'Faturayı ekle'}</button></p>` : noteOnly ? '<p><button class="btn primary">Notu kaydet</button></p><p class="note">Satın alma yalnız Açıklama ve Not alanını değiştirebilir.</p>' : '<p class="note">Faturaları Muhasebe ve yöneticiler değiştirebilir.</p>'}
  </fieldset></form><datalist id="ivnames">${nm.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
  ${id ? `<section class="mt"><h2>Bağlı alım talepleri <span class="sub">${L.length}</span></h2>
    <div class="tablewrap">${L.length ? `<table><thead><tr><th class="nosort">Ürün / iş</th><th class="nosort num">Adet</th><th class="nosort num">Tutar</th><th class="nosort">Durum</th><th class="nosort"></th></tr></thead><tbody>
      ${L.map(p => `<tr data-pid="${p.id}"><td><a href="#/alimlar/${p.id}">${esc(p.item_name)}</a>${p.project ? `<div class="sub">${esc(p.project)}</div>` : ''}</td><td class="num">${p.qty == null ? '—' : fmtQ(p.qty)}</td><td class="num">${fmtMoney(p.total, p.currency)}</td><td>${purPill(p.status)}</td>
        <td><button type="button" class="linkbtn ivun" data-u="${p.id}">çıkar</button></td></tr>`).join('')}</tbody>
      <tfoot><tr class="tfoot"><td colspan="2">Kalemlerin toplamı (TL)</td><td class="num">${fmtTL2(sumL)}</td><td colspan="2" class="sub">${Math.abs(sumL - (+iv.total_try || 0)) > 1 ? 'fatura ile fark: ' + fmtTL2((+iv.total_try || 0) - sumL) : 'faturayla aynı'}</td></tr></tfoot></table>` : '<div class="empty">Bu faturaya bağlı alım talebi yok. Aşağıdan bağlayabilirsiniz.</div>'}</div>
    <section class="panel mt"><h2>Alım talebi bağla</h2><p class="note" style="margin-top:-6px">Faturadaki kalemleri alım talepleriyle eşleştirin; talep sayfasında da bu fatura görünür.</p>
      <input type="search" id="ivq" placeholder="Ara: ürün, proje, tedarikçi…" style="width:100%"><div id="ivcand" class="mt"><p class="sub">Yükleniyor…</p></div>
      <p style="margin:8px 0 0"><button class="btn sm primary" id="ivlink" type="button" disabled>Seçilenleri bağla</button></p></section></section>` : ''}</div>
  <aside>${id ? `<section class="panel"><h2>Özet</h2><dl class="kv"><dt>Genel toplam</dt><dd><b>${iv.is_return ? '−' : ''}${fmtTL2(iv.total_try)}</b></dd><dt>Ay</dt><dd><a href="#" id="ivmon">${monName(iv.period)}</a></dd>${iv.invoice_no ? `<dt>Fatura no</dt><dd>${esc(iv.invoice_no)}</dd>` : ''}${iv.source && iv.source !== 'site' ? `<dt>Kaynak</dt><dd class="sub">${esc(iv.source.replace(/^excel:/, 'Excel · '))}</dd>` : ''}</dl></section>
    <section class="panel mt"><h2>Belgeler</h2><div id="ivfl"><p class="sub">Yükleniyor…</p></div></section>` : `<section class="panel"><h2>İpucu</h2><p class="note" style="margin:0">Faturayı ekledikten sonra PDF'ini yükleyebilir ve ilgili alım taleplerini bağlayabilirsiniz.</p></section>`}</aside></div>`);
  const goMonth = e => { e && e.preventDefault(); prState.mode = 'fatura'; prState.year = iv.period.slice(0, 4); prState.month = String(+iv.period.slice(5, 7)); location.hash = '#/alim-rapor'; };
  q('#ivback').onclick = goMonth; q('#ivmon') && (q('#ivmon').onclick = goMonth);
  if (noteOnly) qa('#ivf input, #ivf select').forEach(el => { if (el.name !== 'description' && el.name !== 'note') el.disabled = true; });
  q('#ivf').onsubmit = async e => {
    e.preventDefault(); const f = e.target, g = n => f[n].value.trim();
    if (noteOnly) { const { error } = await sb.rpc('purchase_invoice_note_set', { p_id:id, p_description:g('description'), p_note:g('note') }); if (error) return toast(dbErr(error), true); toast('Not kaydedildi'); return viewInvoice(id); }
    const o = { period:g('period') + '-01', inv_date:g('inv_date') || null, total_try:num0(g('total_try')), supplier_name:g('supplier_name') || null, supplier_id:f.supplier_id.value ? +f.supplier_id.value : null,
      invoice_no:g('invoice_no') || null, is_return:f.is_return.checked, description:g('description') || null, note:g('note') || null };
    if (!/^\d{4}-\d{2}-01$/.test(o.period)) return toast('Muhasebe ayını seçin', true);
    if (o.total_try == null || !(o.total_try >= 0)) return toast('Genel toplamı girin', true);
    if (!o.supplier_name && !o.supplier_id && !o.is_return) return toast('Tedarikçiyi yazın', true);
    if (!id) { const { data, error } = await sb.from('purchase_invoices').insert({ ...o, source:'site' }).select('id').single(); if (error) return toast(dbErr(error), true);
      toast('Fatura eklendi'); location.hash = '#/fatura/' + data.id; return; }
    const { error } = await sb.from('purchase_invoices').update(o).eq('id', id); if (error) return toast(dbErr(error), true); toast('Kaydedildi'); viewInvoice(id);
  };
  q('#ivdel') && (q('#ivdel').onclick = async () => { if (!confirmTwice(q('#ivdel'), 'Emin misin? Tekrar bas')) return;
    const { data: fl } = await sb.from('purchase_files').select('path').eq('invoice_id', id);
    const { error } = await sb.from('purchase_invoices').delete().eq('id', id); if (error) return toast(dbErr(error), true);
    if ((fl || []).length) sb.storage.from('alim').remove(fl.map(x => x.path)).catch(() => {});
    toast('Fatura silindi'); goMonth(); });
  if (!id) return;
  const loadF = async () => { const { data } = await sb.from('purchase_files').select('*').eq('invoice_id', id).order('created_at');
    fileList(q('#ivfl'), data || [], { canAdd:ed, canDel: f => ed || f.uploaded_by === S.profile.id, prefix:'f/' + id, link:{ invoice_id:id }, kind:'fatura', reload:loadF }); };
  loadF();
  qa('.ivun').forEach(b => b.onclick = async () => { const { error } = await sb.rpc('purchase_invoice_link', { p_invoice:id, p_add:[], p_remove:[+b.dataset.u] }); if (error) return toast(dbErr(error), true); toast('Çıkarıldı'); viewInvoice(id); });
  // aday talepler: bağlı olmayan, sipariş verilmiş / alınmış; önce aynı tedarikçi ve faturaya yakın tarih
  const { data: cd } = await fetchAll(() => sb.from('purchases').select('id,item_name,qty,total,currency,status,purchased_at,requested_at,supplier_id,supplier_text,project,invoice_id,kind')
    .in('status', ['onaylandi', 'proforma', 'siparis_verildi', 'eft_bekliyor', 'alindi']).is('invoice_id', null).order('id', { ascending:false }).limit(3000));
  const ref = Date.parse(iv.inv_date || iv.period), C = (cd || []).filter(p => p.kind !== 'kontrol' && !p.invoice_id).map(p => ({ ...p, sc:(iv.supplier_id && p.supplier_id === iv.supplier_id ? 0 : 1) * 1e12 + Math.abs(Date.parse(p.purchased_at || p.requested_at || '2000-01-01') - ref) }))
    .sort((a, b) => a.sc - b.sc), sel = new Set();
  const supDiff = p => !!(iv.supplier_id && p.supplier_id && p.supplier_id !== iv.supplier_id); // ikisi de listedeki tedarikçiyse ve farklıysa uyarılır
  const draw = () => { const ql = (q('#ivq').value || '').trim().toLocaleLowerCase('tr');
    const rows = C.filter(p => !ql || [p.item_name, p.project, p.supplier_text, supName(p.supplier_id)].join(' ').toLocaleLowerCase('tr').includes(ql)).slice(0, 40);
    q('#ivcand').innerHTML = rows.length ? `<div class="tablewrap"><table><tbody>${rows.map(p => `<tr style="cursor:default"><td style="width:28px"><input type="checkbox" data-c="${p.id}" ${sel.has(p.id) ? 'checked' : ''} aria-label="Seç"></td>
      <td><a href="#/alimlar/${p.id}">${esc(p.item_name)}</a><div class="sub">${esc(supName(p.supplier_id) || p.supplier_text || '')}${p.project ? ' · ' + esc(p.project) : ''}${supDiff(p) ? ' · <span class="amber-txt">faturadan farklı tedarikçi</span>' : ''}</div></td><td class="num">${fmtMoney(p.total, p.currency)}</td><td style="white-space:nowrap">${fmtD(p.purchased_at || p.requested_at)}<div>${purPill(p.status)}</div></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Eşleşen alım talebi yok.</div>';
    qa('#ivcand [data-c]').forEach(c => c.onchange = () => { c.checked ? sel.add(+c.dataset.c) : sel.delete(+c.dataset.c); q('#ivlink').disabled = !sel.size; q('#ivlink').textContent = sel.size ? `Seçilen ${sel.size} talebi bağla` : 'Seçilenleri bağla'; }); };
  draw(); q('#ivq').oninput = draw;
  q('#ivlink').onclick = async e => { const bad = C.filter(p => sel.has(p.id) && supDiff(p)); if (bad.length && !confirmInline(e.currentTarget, `${bad.length} talebin tedarikçisi faturadakinden farklı. Yine de bağlamak için tekrar bas`)) return;
    const { error } = await sb.rpc('purchase_invoice_link', { p_invoice:id, p_add:[...sel], p_remove:[] }); if (error) return toast(dbErr(error), true); toast(sel.size + ' talep bağlandı'); viewInvoice(id); };
}

// ---------------------------------------------------------------- İÇE AKTARMA (yönetici, tek sefer)
function viewStockImport(){
  if (!can('admin')) return viewStock('m');
  const empty = !(S.items || []).length;
  shell('stok-aktar', `<h1>${empty ? 'Stok ve alım verisini içe aktar' : 'Stok görsellerini yükle'}</h1>
  <p class="lede">Claude'un Excel'lerden hazırladığı dosyaları seçin. Dosyalar yalnızca tarayıcınızdan veritabanına gönderilir.</p>
  ${empty ? `<section class="fs" style="max-width:640px"><h2>1 · Veri</h2><label class="f">acrome-stok-aktarim.json<input type="file" id="sif" accept=".json,application/json"></label><p id="sii" class="note"></p><button class="btn primary" id="sib" disabled>İçe aktar</button></section>` : ''}
  <section class="fs" style="max-width:640px"><h2>${empty ? '2 · ' : ''}Parça görselleri</h2><p class="note" style="margin-top:0">${empty ? 'Önce veriyi aktarın. ' : ''}MekanikStok'taki görseller (küçültülmüş). Aynı parçanın görseli varsa yenisiyle değişir.</p>
    <label class="f">acrome-stok-gorseller.json<input type="file" id="gif" accept=".json,application/json" ${empty ? 'disabled' : ''}></label><p id="gii" class="note"></p><button class="btn primary" id="gib" disabled>Görselleri yükle</button></section>`);
  let data = null, imgs = null;
  q('#sif') && (q('#sif').onchange = async e => { data = null; q('#sib').disabled = true;
    try { data = JSON.parse(await e.target.files[0].text()); } catch { q('#sii').textContent = 'Dosya okunamadı.'; return; }
    if (data.format !== 'acrome-stok-1') { q('#sii').textContent = 'Bu dosya beklenen biçimde değil.'; data = null; return; }
    q('#sii').innerHTML = `${data.stock_items.length} parça · ${data.boms.length} BOM (${data.bom_lines.length} kalem) · ${data.pcb_boards.length} PCB kartı · ${(data.pcb_versions || []).length} PCB versiyonu · ${data.pcb_log.length} PCB takip kaydı · ${data.motor_tests.length} motor testi · ${data.purchases.length} alım · ${data.suppliers.length} tedarikçi`;
    q('#sib').disabled = false; });
  q('#sib') && (q('#sib').onclick = async () => { const b = q('#sib'); b.disabled = true; b.textContent = 'Aktarılıyor…';
    const { data: res, error } = await sb.rpc('stock_admin_import', { j:data });
    if (error) { b.disabled = false; b.textContent = 'İçe aktar'; return toast(dbErr(error), true); }
    if ((data.pcb_versions || []).length) { const r = await sb.from('pcb_versions').insert(data.pcb_versions.map(({ id, ...v }) => v)); if (r.error) toast('PCB versiyonları: ' + dbErr(r.error), true); }
    S.stockLoaded = false; await loadStock(true); await loadPurCount();
    toast(`Aktarıldı: ${res.stock_items || 0} parça, ${res.purchases || 0} alım. Şimdi görselleri yükleyin.`); viewStockImport(); });
  q('#gif').onchange = async e => { imgs = null; q('#gib').disabled = true;
    try { imgs = JSON.parse(await e.target.files[0].text()); } catch { q('#gii').textContent = 'Dosya okunamadı.'; return; }
    if (imgs.format !== 'acrome-stok-gorsel-1') { q('#gii').textContent = 'Bu dosya beklenen biçimde değil.'; imgs = null; return; }
    q('#gii').textContent = `${imgs.images.length} görsel bulundu.`; q('#gib').disabled = false; };
  q('#gib').onclick = async () => { const b = q('#gib'); b.disabled = true; let n = 0;
    const ids = new Set((S.items || []).map(i => i.id)), list = imgs.images.filter(x => ids.has(x.item_id));
    for (let k = 0; k < list.length; k += 15) {
      b.textContent = `Yükleniyor… ${k}/${list.length}`;
      const { error } = await sb.from('stock_item_images').upsert(list.slice(k, k + 15).map(x => ({ item_id:x.item_id, mime:x.mime, data:x.data, updated_at:new Date().toISOString() })));
      if (error) { toast(dbErr(error), true); break; } n += Math.min(15, list.length - k); }
    b.textContent = 'Görselleri yükle'; toast(`${n} görsel yüklendi`); q('#gii').textContent = `${n} görsel yüklendi.`; };
}

// ---------------------------------------------------------------- ÇALIŞMA PLANI (ortak haftalık tablo; kodda 'att')
const ATT = { x:['Geldi','att-x','Geldi'], G:['Geç geldi','att-g','Geç'], '-':['Gelmedi','att-no','Gelmedi'], 'İ':['İzinli','att-i','İzinli'], R:['Raporlu','att-r','Raporlu'], U:['Uzaktan çalıştı','att-u','Uzaktan'], '/':['Yarım gün','att-h','Yarım'], T:['Tatil / çalışma günü değil','att-c','Tatil'] };
// hücre seçici (açılır kutu yerine renkli liste)
let attPop = null;
const closeAttPop = () => { if (!attPop) return; attPop.remove(); attPop = null; document.removeEventListener('mousedown', attOutside, true); window.removeEventListener('scroll', closeAttPop, true); };
function attOutside(e){ if (attPop && !attPop.contains(e.target) && !e.target.closest('.attcell')) closeAttPop(); }
function openAttPop(btn, cur, onPick){
  closeAttPop();
  const el = document.createElement('div'); el.className = 'attpop'; el.setAttribute('role', 'menu');
  el.innerHTML = Object.entries(ATT).map(([k, v]) => `<button type="button" role="menuitem" data-k="${esc(k)}" class="${cur === k ? 'on' : ''}">${attBadge(k)}<span>${v[0]}</span>${cur === k ? '<span class="ck">✓</span>' : ''}</button>`).join('')
    + (onPick.time ? '<button type="button" role="menuitem" data-k="__t" class="clr">🕘 Geliş / çıkış saati gir…</button>' : '')
    + (cur ? '<button type="button" role="menuitem" data-k="" class="clr">Hücreyi temizle</button>' : '');
  document.body.appendChild(el); attPop = el;
  const r = btn.getBoundingClientRect(), h = el.offsetHeight, w = el.offsetWidth;
  el.style.top = (r.bottom + 6 + h > innerHeight && r.top - h - 6 > 0 ? r.top - h - 6 : r.bottom + 6) + 'px';
  el.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px';
  const items = [...el.querySelectorAll('button')];
  items.forEach(b => b.onclick = () => { closeAttPop(); onPick(b.dataset.k); btn.focus(); });
  el.onkeydown = e => { const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { closeAttPop(); btn.focus(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus(); }
    else { const b = items.find(x => x.dataset.k && x.dataset.k.toLocaleLowerCase('tr') === e.key.toLocaleLowerCase('tr')); if (b) { e.preventDefault(); b.click(); } } };
  (el.querySelector('button.on') || items[0]).focus();
  setTimeout(() => { document.addEventListener('mousedown', attOutside, true); window.addEventListener('scroll', closeAttPop, true); });
}
const hm = t => t ? String(t).slice(0, 5) : '';
const attTimeTxt = t => t && (t.arrive || t.leave) ? `${hm(t.arrive) || '?'}–${hm(t.leave) || '…'}` : '';
const attCell = (c, t, lk) => (c && ATT[c] ? `<b>${esc(c)}</b><span>${ATT[c][2]}${lk ? ' 🔒' : ''}</span>` : '<span>Seç</span>') + (attTimeTxt(t) ? `<i class="atttime">${attTimeTxt(t)}</i>` : '');
// geliş / çıkış saati kutusu (geç gelen kişi geliş saatini, telafi için çıkış saatini girer)
function openTimePop(btn, pid, day, cur, ws, we, onDone){
  closeAttPop(); const lock = attLocked(day);
  const el = document.createElement('div'); el.className = 'attpop timepop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Geliş / çıkış saati');
  el.innerHTML = `<form novalidate><b>${fmtD(day)} · saat</b><p class="sub" style="margin:2px 0 8px">Mesai ${hm(ws)}–${hm(we)}. Geç geldiysen geliş saatini gir; geç çıkarak telafi ettiysen çıkış saatini de gir.</p>
    <div class="row r2"><label class="f">Geliş<input type="time" name="arrive" value="${hm(cur && cur.arrive)}"></label><label class="f">Çıkış<input type="time" name="leave" value="${hm(cur && cur.leave)}"></label></div>
    <label class="f">Not <span class="hint">isteğe bağlı</span><input type="text" name="note" maxlength="300" value="${esc((cur && cur.note) || '')}" placeholder="ör. doktor, trafik, telafi"></label>
    ${lock ? `<p class="note" style="margin:8px 0 0">${ATT_LOCK}</p>` : ''}<p class="btnrow" style="margin:8px 0 0">${lock ? '' : `<button class="btn sm primary">Kaydet</button>${cur ? '<button type="button" class="btn sm" data-x>Saati sil</button>' : ''}`}<button type="button" class="btn sm ghost" data-c>Vazgeç</button></p></form>`;
  document.body.appendChild(el); attPop = el;
  const r = btn.getBoundingClientRect(), h = el.offsetHeight, w = el.offsetWidth;
  el.style.top = Math.max(8, r.bottom + 6 + h > innerHeight && r.top - h - 6 > 0 ? r.top - h - 6 : Math.min(r.bottom + 6, innerHeight - h - 8)) + 'px';
  el.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px';
  const f = el.querySelector('form'); setTimeout(() => (f.arrive.value ? f.leave : f.arrive).focus());
  el.onkeydown = e => { if (e.key === 'Escape') { closeAttPop(); btn.focus(); } };
  f.querySelector('[data-c]').onclick = () => { closeAttPop(); btn.focus(); };
  const x = f.querySelector('[data-x]'); x && (x.onclick = async () => { const { error } = await sb.from('att_times').delete().eq('person_id', pid).eq('day', day);
    if (error) return toast(dbErr(error), true); closeAttPop(); toast('Saat silindi'); onDone(null); });
  f.onsubmit = async e => { e.preventDefault(); const a = f.arrive.value || null, l = f.leave.value || null;
    if (!a && !l) return toast('Geliş ya da çıkış saati girin', true); if (a && l && l <= a) return toast('Çıkış, gelişten sonra olmalı', true);
    const row = { person_id:pid, day, arrive:a, leave:l, note:f.note.value.trim() || null };
    const { error } = await sb.from('att_times').upsert(row); if (error) return toast(dbErr(error), true); closeAttPop(); toast('Saat kaydedildi'); onDone(row); };
  setTimeout(() => { document.addEventListener('mousedown', attOutside, true); });
}
const ATT_DN = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum'];
const ATT_LOCK = 'Geçmiş haftaların saatleri kilitli. Değişiklik için yöneticiye sor.';
const attLocked = day => !can('admin') && day < mondayOf(today());
const mondayOf = d => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return ymd(x); };
const fmtDM = d => d.slice(8, 10) + '.' + d.slice(5, 7);
const attBadge = c => c && ATT[c] ? `<span class="attb ${ATT[c][1]}" title="${ATT[c][0]}">${esc(c)}</span>` : '';
const attMine = people => { const e = (S.profile.email || '').toLowerCase(); const m = (people || []).find(p => (p.email || '').toLowerCase() === e); return m ? m.id : null; };
// Bugün kartı ve menü için: bugünün kayıtları
async function loadAttToday(){
  const [p, d] = await Promise.all([sb.from('att_people').select('id,name,email,active,sort').order('sort').order('name'), sb.from('att_days').select('person_id,code').eq('day', today())]);
  S.att = { people:(p.data || []).filter(x => x.active), all:p.data || [], days:d.data || [] };
  S.attMe = attMine(S.att.all);
}
const attTodayEmpty = () => { const wd = new Date().getDay(); return !!S.att && S.attMe != null && wd >= 1 && wd <= 5 && !S.att.days.some(x => x.person_id === S.attMe); };
const attTodaySection = () => {
  if (!S.att || !S.att.people.length) return null;
  const wd = new Date().getDay(); if (wd < 1 || wd > 5) return null;
  const cOf = id => (S.att.days.find(x => x.person_id === id) || {}).code || '';
  const grp = (codes) => S.att.people.filter(p => codes.includes(cOf(p.id))).map(p => esc(p.name));
  const rows = [];
  if (attTodayEmpty()) rows.push({ href:'#/calisma-plani', main:'<b>Bugünkü yoklama hücren boş</b>', sub:'Kendi satırından bugünü seç', meta:'<span class="late-txt">doldur</span>', hot:true });
  const add = (label, codes) => { const n = grp(codes); if (n.length) rows.push({ href:'#/calisma-plani', main:label, sub:n.join(', '), meta:`<b>${n.length}</b> kişi`, hot:false }); };
  add('İşte', ['x', 'G', '/']); add('Uzaktan', ['U']); add('İzinli / raporlu', ['İ', 'R']); add('Gelmedi', ['-']);
  const empty = S.att.people.filter(p => !cOf(p.id)).map(p => esc(p.name));
  if (empty.length) rows.push({ href:'#/calisma-plani', main:'Henüz doldurmayan', sub:empty.join(', '), meta:`<b>${empty.length}</b> kişi`, hot:false });
  return { id:'att', title:'Bugün ekip', link:'#/calisma-plani', rows, empty:'Kayıt yok.', alert:attTodayEmpty(), count:S.att.people.filter(p => cOf(p.id)).length, max:6 };
};

const attState = { week:'' };
const attWrite = (pid, d, v) => v ? sb.from('att_days').upsert({ person_id:pid, day:d, code:v, updated_by:S.profile.id, updated_at:new Date().toISOString() }) : sb.from('att_days').delete().eq('person_id', pid).eq('day', d);
async function viewAttendance(arg){
  if (!arg && yOn('calisma-plani')) return yAtt();
  const s = attState, td = today();
  if (arg && /^\d{4}-\d{2}-\d{2}$/.test(arg)) s.week = mondayOf(arg);
  if (!s.week) s.week = mondayOf(td);
  const days = [0, 1, 2, 3, 4].map(i => addDays(s.week, i));
  const [pr, dr, nr, tr] = await Promise.all([sb.from('att_people').select('*').order('sort').order('name'),
    sb.from('att_days').select('person_id,day,code,admin_lock').gte('day', days[0]).lte('day', days[4]), sb.from('att_week_notes').select('person_id,note').eq('week', s.week),
    sb.from('att_times').select('person_id,day,arrive,leave,note').gte('day', days[0]).lte('day', days[4])]);
  if (pr.error) return shell('calisma-plani', `<h1>Haftalık yoklama</h1><div class="empty">${esc(dbErr(pr.error))}</div>`);
  const all = pr.data || [], people = all.filter(p => p.active), D = dr.data || [], N = nr.data || [], T = tr.error ? [] : (tr.data || []);
  const tOf = (pid, d) => T.find(x => x.person_id === pid && x.day === d);
  const me = attMine(all), adm = can('admin'), canEd = pid => adm || pid === me;
  const code = (pid, d) => (D.find(x => x.person_id === pid && x.day === d) || {}).code || '';
  const lockOf = (pid, d) => !!(D.find(x => x.person_id === pid && x.day === d) || {}).admin_lock; // yönetici "G" işaretledi
  const note = pid => (N.find(x => x.person_id === pid) || {}).note || '';
  const inWeek = days.includes(td), thisWeek = s.week === mondayOf(td);
  const filled = d => people.filter(p => code(p.id, d)).length;
  shell('calisma-plani', `<div class="pagehead"><div><h1>Haftalık yoklama</h1><p class="lede">Ortak tablo: herkes kendi satırını doldurur, herkes tabloyu görür. Hücresi boş kalanlara iş günü 16:00'da e-posta hatırlatması gider.</p></div>
    <div style="display:flex;gap:8px;align-items:center;min-width:0"><nav class="subnav" aria-label="Yoklama sayfaları"><a class="btn sm" href="#/gec-kalma">Geç kalma / telafi</a>${can('admin', 'muhasebe') ? '<a class="btn sm" href="#/calisma-raporu">Aylık rapor</a>' : ''}${adm ? '<a class="btn sm" href="#/calisma-kisiler">Kişiler</a>' : ''}</nav>${bellBtn()}</div></div>
  ${me == null && !adm ? `<div class="banner">E-posta adresin (${esc(S.profile.email || '')}) yoklama listesinde yok; yöneticiden eklemesini iste.</div>` : ''}
  ${me != null && inWeek && new Date().getDay() >= 1 && new Date().getDay() <= 5 && !code(me, td) ? '<div class="banner countday"><b>Bugünkü hücren boş.</b> Kendi satırında bugünün hücresinden durumunu seç.</div>' : ''}
  <div class="toolbar"><div class="seg"><button id="awp" type="button">← Önceki</button><button id="awt" type="button" class="${thisWeek ? 'on' : ''}">Bu hafta</button><button id="awn" type="button">Sonraki →</button></div>
    <b>${fmtD(days[0])} – ${fmtD(days[4])}</b></div>
  <div class="tablewrap"><table class="att"><thead><tr><th class="nosort">Ad</th>${days.map((d, i) => `<th class="nosort c${d === td ? ' today' : ''}">${ATT_DN[i]} <span class="sub">${fmtDM(d)}</span><div class="sub">${filled(d)}/${people.length}${adm && filled(d) < people.length ? ` · <button type="button" class="linkbtn atthol" data-d="${d}" title="Boş hücrelere T (tatil) yaz: resmi tatil vb.">tatil</button>` : ''}</div></th>`).join('')}<th class="nosort">Açıklama</th></tr></thead><tbody>
    ${people.map(p => `<tr data-p="${p.id}" class="${p.id === me ? 'mine' : ''}" style="cursor:default"><td><b style="font-weight:600">${esc(p.name)}</b>${p.id === me ? ' <span class="sub">(sen)</span>' : ''}</td>
      ${days.map(d => { const c = code(p.id, d); return `<td class="c${d === td ? ' today' : ''}">${canEd(p.id)
        ? `<button type="button" class="attcell ${c ? ATT[c][1] : 'empty'}" data-d="${d}" aria-haspopup="menu" aria-label="${esc(p.name)} ${fmtD(d)}: ${c ? ATT[c][0] : 'boş'}${lockOf(p.id, d) ? ', yönetici işaretledi' : ''}">${attCell(c, tOf(p.id, d), lockOf(p.id, d))}</button>`
        : attBadge(c) || '<span class="sub">·</span>'}</td>`; }).join('')}
      <td>${canEd(p.id) ? `<input type="text" class="attnote" value="${esc(note(p.id))}" placeholder="Part-time günleri, açıklama…">` : `<span class="sub">${esc(note(p.id))}</span>`}</td></tr>`).join('')}
  </tbody></table></div>
  <p class="note">Kodlar: ${Object.entries(ATT).map(([k, v]) => `${attBadge(k)} ${v[0]}`).join(' · ')} · Boş hücre: henüz girilmedi. <b>G</b> seçince geliş saati sorulur. Yöneticinin işaretlediği G (🔒) değiştirilemez, yalnız saati girilir. Geç çıkarak telafi ettiysen hücreden “saat gir” ile çıkış saatini ekle. Ay sonu eksik saat: <a href="#/gec-kalma">Geç kalma / telafi</a>.</p>`);
  const go = w => { s.week = w; viewAttendance(); };
  q('#awp').onclick = () => go(addDays(s.week, -7)); q('#awn').onclick = () => go(addDays(s.week, 7)); q('#awt').onclick = () => go(mondayOf(td));
  bindBell();
  const pOf = pid => all.find(p => p.id === pid) || {};
  const askTime = (btn, pid, d) => openTimePop(btn, pid, d, tOf(pid, d), pOf(pid).work_start || '09:00', pOf(pid).work_end || '18:00', row => {
    const i = T.findIndex(x => x.person_id === pid && x.day === d); if (i >= 0) T.splice(i, 1); if (row) T.push(row); btn.innerHTML = attCell(code(pid, d), tOf(pid, d), lockOf(pid, d)); btn.focus(); });
  qa('.attcell').forEach(btn => btn.onclick = () => { const pid = +btn.closest('tr').dataset.p, d = btn.dataset.d;
    if (!adm && lockOf(pid, d)) { if (!tr.error && d <= td) return askTime(btn, pid, d); return toast('Bu günü yönetici geç olarak işaretledi; değiştirilemez.', true); }
    const pick = async v => { if (v === '__t') return askTime(btn, pid, d); if (v === code(pid, d) && !(adm && v === 'G' && !lockOf(pid, d))) return; // yönetici kişinin yazdığı G'yi yeniden seçerek kilitler
    const r = await attWrite(pid, d, v);
    if (r.error) { toast(dbErr(r.error), true); return viewAttendance(); }
    const x = D.find(y => y.person_id === pid && y.day === d);
    const lk = adm && v === 'G';
    if (v) { if (x) Object.assign(x, { code:v, admin_lock:lk }); else D.push({ person_id:pid, day:d, code:v, admin_lock:lk }); } else if (x) D.splice(D.indexOf(x), 1);
    btn.className = 'attcell ' + (v ? ATT[v][1] : 'empty'); btn.innerHTML = attCell(v, tOf(pid, d), lk);
    if (d === td) { await loadAttToday(); } toast('Kaydedildi');
    if (v === 'G' && !(tOf(pid, d) || {}).arrive && d <= td) askTime(btn, pid, d); };
    pick.time = !tr.error && d <= td; openAttPop(btn, code(pid, d), pick); });
  qa('.attnote').forEach(inp => inp.onchange = async () => { const pid = +inp.closest('tr').dataset.p, v = inp.value.trim();
    const r = v ? await sb.from('att_week_notes').upsert({ person_id:pid, week:s.week, note:v, updated_by:S.profile.id, updated_at:new Date().toISOString() }) : await sb.from('att_week_notes').delete().eq('person_id', pid).eq('week', s.week);
    if (r.error) return toast(dbErr(r.error), true); toast('Not kaydedildi'); });
  qa('.atthol').forEach(b => b.onclick = async () => { if (!confirmTwice(b, 'tekrar bas')) return; const d = b.dataset.d;
    const rows = people.filter(p => !code(p.id, d)).map(p => ({ person_id:p.id, day:d, code:'T', updated_by:S.profile.id }));
    const { error } = await sb.from('att_days').upsert(rows); if (error) return toast(dbErr(error), true); toast(`${rows.length} kişiye T (tatil) yazıldı`); if (d === td) await loadAttToday(); viewAttendance(); });
}

// aylık rapor (yöneticiler)
const attRep = { month:'' };
async function viewAttReport(){
  if (!can('admin', 'muhasebe')) return viewAttendance();
  const s = attRep, td = today(); if (!s.month) s.month = td.slice(0, 7);
  const [y, m] = s.month.split('-').map(Number), first = s.month + '-01', last = ymd(new Date(y, m, 0));
  const [pr, dr, mr] = await Promise.all([sb.from('att_people').select('*').order('sort').order('name'), fetchAll(() => sb.from('att_days').select('person_id,day,code').gte('day', first).lte('day', last).order('day')), sb.rpc('att_month', { p_month:first })]);
  const P = (pr.data || []), D = dr.data || [], LM = new Map((mr.data || []).map(r => [r.person_id, r]));
  const lm = (pid, k) => +((LM.get(pid) || {})[k]) || 0;
  const wd = []; for (let d = new Date(y, m - 1, 1); d.getMonth() === m - 1; d.setDate(d.getDate() + 1)) if (d.getDay() >= 1 && d.getDay() <= 5) wd.push(ymd(d));
  const upto = wd.filter(d => d <= td);
  const code = (pid, d) => (D.find(x => x.person_id === pid && x.day === d) || {}).code || '';
  const rows = P.filter(p => p.active || D.some(x => x.person_id === p.id)).map(p => {
    const c = k => wd.filter(d => code(p.id, d) === k).length;
    const o = { p, x:c('x'), G:c('G'), U:c('U'), h:c('/'), I:c('İ'), R:c('R'), no:c('-'), C:c('T'), bos:upto.filter(d => !code(p.id, d)).length };
    const base = upto.filter(d => !['T', 'İ', 'R'].includes(code(p.id, d))).length;
    o.work = wd.length - o.C; o.rate = base ? Math.round(((upto.filter(d => ['x', 'G', 'U'].includes(code(p.id, d))).length + upto.filter(d => code(p.id, d) === '/').length * 0.5) / base) * 100) : null; return o; });
  const tot = k => rows.reduce((a, r) => a + r[k], 0);
  const mName = MONTHS_LONG[m - 1] + ' ' + y;
  shell('calisma-raporu', `<p><a href="#/calisma-plani">← Haftalık yoklama</a></p><div class="pagehead"><div><h1>Aylık yoklama raporu</h1><p class="lede">${esc(mName)} · ${wd.length} iş günü (bugüne kadar ${upto.length}). Katılım = (geldi + geç + uzaktan + yarım gün × ½) ÷ (geçen iş günü − izin − rapor − tatil).</p></div>
    <div style="display:flex;gap:8px"><a class="btn" href="#/gec-kalma/${s.month}">Geç kalma / telafi</a><button class="btn" id="arcsv">CSV indir</button></div></div>
  <div class="toolbar"><label class="f" style="width:180px">Ay<input type="month" id="arm" value="${s.month}"></label></div>
  <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    <div class="kpi"><div class="l">Geç kalma</div><div class="v">${tot('G')}</div><div class="d">bu ay toplam</div></div>
    <div class="kpi ${tot('no') ? 'alert' : ''}"><div class="l">Gelmedi</div><div class="v">${tot('no')}</div><div class="d">habersiz / izinsiz gün</div></div>
    <div class="kpi"><div class="l">İzinli + raporlu</div><div class="v">${tot('I') + tot('R')}</div><div class="d">gün</div></div>
    <div class="kpi ${tot('bos') ? 'alert' : ''}"><div class="l">Boş hücre</div><div class="v">${tot('bos')}</div><div class="d">doldurulmamış iş günü</div></div></div>
  <section class="mt"><h2>Kişi bazında</h2><div class="tablewrap"><table><thead><tr>${['Ad', 'İş günü', 'Geldi', 'Geç', 'Geç süre', 'Telafi', 'Net eksik', 'Uzaktan', 'Yarım', 'İzinli', 'Raporlu', 'Gelmedi', 'Boş', 'Katılım'].map((h, i) => `<th class="nosort${i ? ' num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(r => `<tr style="cursor:default"><td><b style="font-weight:600">${esc(r.p.name)}</b>${r.p.active ? '' : ' <span class="sub">(pasif)</span>'}</td><td class="num">${r.work}</td><td class="num">${r.x || ''}</td><td class="num ${r.G ? 'late-txt' : ''}">${r.G || ''}</td><td class="num">${lm(r.p.id, 'late_min') ? fmtMin(lm(r.p.id, 'late_min')) : ''}</td><td class="num ok-txt">${lm(r.p.id, 'comp_min') ? fmtMin(lm(r.p.id, 'comp_min')) : ''}</td><td class="num ${lm(r.p.id, 'net_min') ? 'late-txt' : ''}"><b>${lm(r.p.id, 'net_min') ? fmtMin(lm(r.p.id, 'net_min')) : ''}</b></td><td class="num">${r.U || ''}</td><td class="num">${r.h || ''}</td><td class="num">${r.I || ''}</td><td class="num">${r.R || ''}</td><td class="num ${r.no ? 'late-txt' : ''}">${r.no || ''}</td><td class="num ${r.bos ? 'warn-txt' : ''}">${r.bos || ''}</td><td class="num"><b>${r.rate == null ? '—' : r.rate + '%'}</b></td></tr>`).join('')}
  </tbody></table></div></section>
  <section class="mt"><h2>Gün gün</h2><div class="tablewrap"><table class="att attm"><thead><tr><th class="nosort">Ad</th>${wd.map(d => `<th class="nosort c${d === td ? ' today' : ''}">${+d.slice(8)}<div class="sub">${['P','S','Ç','P','C'][(new Date(d + 'T00:00:00').getDay() + 6) % 7]}</div></th>`).join('')}</tr></thead><tbody>
    ${rows.map(r => `<tr style="cursor:default"><td>${esc(r.p.name)}</td>${wd.map(d => `<td class="c${d === td ? ' today' : ''}">${attBadge(code(r.p.id, d)) || (d <= td ? '<span class="sub">·</span>' : '')}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div></section>`);
  q('#arm').onchange = e => { if (e.target.value) { s.month = e.target.value; viewAttReport(); } };
  q('#arcsv').onclick = () => { const head = ['Ad', ...wd, 'Geldi', 'Geç', 'Uzaktan', 'Yarım', 'İzinli', 'Raporlu', 'Gelmedi', 'Boş', 'Katılım %', 'Geç dk', 'Telafi dk', 'Net eksik dk'];
    const lines = [head, ...rows.map(r => [r.p.name, ...wd.map(d => code(r.p.id, d)), r.x, r.G, r.U, r.h, r.I, r.R, r.no, r.bos, r.rate ?? '', lm(r.p.id, 'late_min'), lm(r.p.id, 'comp_min'), lm(r.p.id, 'net_min')])].map(x => x.map(c => `"${csvSafe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines], { type:'text/csv;charset=utf-8' })); a.download = `calisma-raporu-${s.month}.csv`; a.click(); };
}

// geç kalma / telafi (ay sonu eksik saat): yönetici + muhasebe herkesi, diğerleri kendini görür
const fmtMin = m => { m = Math.round(+m || 0); if (!m) return '—'; const h = Math.floor(m / 60), r = m % 60; return h ? `${h} sa${r ? ' ' + r + ' dk' : ''}` : `${r} dk`; };
const lateState = { month:'' };
async function viewAttLate(arg){
  const s = lateState, td = today(); if (arg && /^\d{4}-\d{2}$/.test(arg)) s.month = arg; if (!s.month) s.month = td.slice(0, 7);
  const [y, m] = s.month.split('-').map(Number), all = can('admin', 'muhasebe');
  const [rr, pr] = await Promise.all([sb.rpc('att_month', { p_month:s.month + '-01' }), sb.from('att_people').select('id,name,email,active,work_start,work_end').order('sort').order('name')]);
  const P = pr.data || [], me = attMine(P), R = rr.data || [], mName = MONTHS_LONG[m - 1] + ' ' + y;
  if (rr.error) return shell('gec-kalma', `<h1>Geç kalma / telafi</h1><div class="empty">${esc(dbErr(rr.error))}</div>`);
  const tot = k => R.reduce((a, r) => a + (+r[k] || 0), 0);
  const canAdd = all ? P.filter(p => p.active) : P.filter(p => p.id === me);
  const dayRow = x => `<tr style="cursor:default"><td style="white-space:nowrap">${fmtD(x.day)} <span class="sub">${['Paz','Pzt','Sal','Çar','Per','Cum','Cmt'][new Date(x.day + 'T00:00:00').getDay()]}</span></td><td>${attBadge(x.code) || '<span class="sub">—</span>'}</td><td class="mono">${hm(x.arrive) || (x.code === 'G' ? '<span class="warn-txt">saat yok</span>' : '—')}</td><td class="mono">${hm(x.leave) || '—'}</td><td class="num ${x.late ? 'late-txt' : ''}">${x.late ? fmtMin(x.late) : ''}</td><td class="num ${x.comp ? 'ok-txt' : ''}">${x.comp ? fmtMin(x.comp) : ''}</td><td class="sub">${esc(x.note || '')}</td></tr>`;
  shell('gec-kalma', `<p><a href="#/calisma-plani">← Haftalık yoklama</a></p><div class="pagehead"><div><h1>Geç kalma / telafi</h1>
    <p class="lede">${esc(mName)}. Geç = iş günü geliş saati − mesai başlangıcı. Telafi = mesai bitişinden sonra çalışılan süre, hafta sonu / tatil gününde çalışılan sürenin tamamı. <b>Net eksik = geç − telafi.</b> ${all ? 'Yönetici ve muhasebe herkesi görür.' : 'Bu sayfada yalnız kendi kaydını görürsün; muhasebe ve yöneticiler de görür.'}</p></div>
    ${all ? '<button class="btn" id="lcsv">CSV indir</button>' : ''}</div>
  <div class="toolbar"><label class="f" style="width:180px">Ay<input type="month" id="lm" value="${s.month}"></label></div>
  ${all ? `<div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    <div class="kpi"><div class="l">Geç gün</div><div class="v">${tot('late_days')}</div><div class="d">toplam</div></div>
    <div class="kpi"><div class="l">Geç süre</div><div class="v">${fmtMin(tot('late_min'))}</div><div class="d">telafi öncesi</div></div>
    <div class="kpi"><div class="l">Telafi</div><div class="v">${fmtMin(tot('comp_min'))}</div><div class="d">geç çıkış + hafta sonu</div></div>
    <div class="kpi ${tot('late_no_time') ? 'alert' : ''}"><div class="l">Saati girilmemiş</div><div class="v">${tot('late_no_time')}</div><div class="d">G yazılı ama saat yok</div></div></div>` : ''}
  ${R.length ? `<div class="tablewrap mt"><table><thead><tr><th class="nosort">Ad</th><th class="nosort">Mesai</th><th class="nosort num">Geç gün</th><th class="nosort num">Geç süre</th><th class="nosort num">Telafi</th><th class="nosort num">Net eksik</th><th class="nosort num">Saati yok</th><th class="nosort"></th></tr></thead><tbody>
    ${R.map(r => `<tr data-p="${r.person_id}" style="cursor:default" class="${r.person_id === me ? 'mine' : ''}"><td><b style="font-weight:600">${esc(r.name)}</b>${r.active ? '' : ' <span class="sub">(pasif)</span>'}</td><td class="mono sub">${hm(r.work_start)}–${hm(r.work_end)}</td>
      <td class="num">${r.late_days || ''}</td><td class="num ${r.late_min ? 'late-txt' : ''}">${r.late_min ? fmtMin(r.late_min) : ''}</td><td class="num ${r.comp_min ? 'ok-txt' : ''}">${r.comp_min ? fmtMin(r.comp_min) : ''}</td>
      <td class="num"><b class="${r.net_min ? 'late-txt' : ''}">${r.net_min ? fmtMin(r.net_min) : (r.late_min ? '0 ✓' : '')}</b></td><td class="num ${r.late_no_time ? 'warn-txt' : ''}">${r.late_no_time || ''}</td>
      <td>${(r.days || []).length ? `<button type="button" class="linkbtn ldet">${(r.days || []).length} gün ▾</button>` : ''}</td></tr>
      <tr class="ldrow" data-for="${r.person_id}" hidden><td colspan="8"><div class="tablewrap"><table><thead><tr><th class="nosort">Gün</th><th class="nosort">Kod</th><th class="nosort">Geliş</th><th class="nosort">Çıkış</th><th class="nosort num">Geç</th><th class="nosort num">Telafi</th><th class="nosort">Not</th></tr></thead><tbody>${(r.days || []).map(dayRow).join('')}</tbody></table></div></td></tr>`).join('')}
  </tbody></table></div>` : `<div class="empty mt">${me == null && !all ? 'E-posta adresin yoklama listesinde yok; yöneticiden eklemesini iste.' : 'Bu ay kayıt yok.'}</div>`}
  ${canAdd.length ? `<section class="panel mt" style="max-width:760px"><h2>Saat / telafi gir</h2><p class="note" style="margin-top:0">Geç geldiğin bir günün geliş saatini, geç çıktığın günün çıkış saatini ya da hafta sonu / tatilde telafi için çalıştığın saatleri gir. Aynı günü tekrar girersen kayıt güncellenir.${can('admin') ? '' : ' ' + ATT_LOCK}</p>
    <form id="ltf" class="fs plain" novalidate><div class="row r4">${all ? `<label class="f">Kişi<select name="pid">${canAdd.map(p => `<option value="${p.id}" ${p.id === me ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : `<input type="hidden" name="pid" value="${me}">`}
      <label class="f">Gün<input type="date" name="day" ${can('admin') ? '' : `min="${mondayOf(td)}"`} max="${td}" value="${td}"></label><label class="f">Geliş<input type="time" name="arrive"></label><label class="f">Çıkış<input type="time" name="leave"></label></div>
      <label class="f">Not <span class="hint">isteğe bağlı</span><input type="text" name="note" maxlength="300" placeholder="ör. Cumartesi telafi, doktor randevusu"></label>
      <p><button class="btn primary">Kaydet</button></p></form></section>` : ''}`);
  q('#lm').onchange = e => { if (e.target.value) { s.month = e.target.value; viewAttLate(); } };
  qa('.ldet').forEach(b => b.onclick = () => { const r = q(`.ldrow[data-for="${b.closest('tr').dataset.p}"]`); r.hidden = !r.hidden; b.textContent = b.textContent.replace(/[▾▴]/, r.hidden ? '▾' : '▴'); });
  q('#ltf') && (q('#ltf').onsubmit = async e => { e.preventDefault(); const f = e.target, a = f.arrive.value || null, l = f.leave.value || null;
    if (!f.day.value) return toast('Gün seçin', true); if (!a && !l) return toast('Geliş ya da çıkış saati girin', true); if (a && l && l <= a) return toast('Çıkış, gelişten sonra olmalı', true);
    const { error } = await sb.from('att_times').upsert({ person_id:+f.pid.value, day:f.day.value, arrive:a, leave:l, note:f.note.value.trim() || null });
    if (error) return toast(dbErr(error), true); toast('Kaydedildi'); s.month = f.day.value.slice(0, 7); viewAttLate(); });
  q('#lcsv') && (q('#lcsv').onclick = () => { const head = ['Ad', 'Mesai başlangıç', 'Mesai bitiş', 'Geç gün', 'Geç dk', 'Telafi dk', 'Net eksik dk', 'Saati girilmemiş G'];
    const lines = [head, ...R.map(r => [r.name, hm(r.work_start), hm(r.work_end), r.late_days, r.late_min, r.comp_min, r.net_min, r.late_no_time])].map(x => x.map(c => `"${csvSafe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines], { type:'text/csv;charset=utf-8' })); a.download = `gec-kalma-${s.month}.csv`; a.click(); });
}

// kişiler (yöneticiler)
async function viewAttPeople(){
  if (!can('admin')) return viewAttendance();
  const [pr, ur] = await Promise.all([sb.from('att_people').select('*').order('sort').order('name'), sb.from('profiles').select('email,roles')]);
  const P = pr.data || [], acc = new Map((ur.data || []).map(u => [(u.email || '').toLowerCase(), u]));
  const st = p => { const u = p.email && acc.get(p.email.toLowerCase()); return !p.email ? '<span class="warn-txt">e-posta yok · hatırlatma gitmez</span>' : !u ? '<span class="sub">hesabı yok · tabloyu dolduramaz, hatırlatma gider</span>' : (u.roles || []).length ? '<span class="ok-txt">hesabı var</span>' : '<span class="warn-txt">hesabı var, rolü yok</span>'; };
  shell('calisma-kisiler', `<p><a href="#/calisma-plani">← Haftalık yoklama</a></p><div class="pagehead"><div><h1>Yoklama kişileri</h1><p class="lede">Tablodaki satırlar. Kişi kendi satırını doldurabilmek için bu e-postayla sitede hesap açmalı; hesabına Kullanıcılar sayfasından en az <b>Personel</b> rolü verilmeli (Personel yalnızca yoklamayı görür). Hatırlatma e-postası bu adrese gider.</p></div></div>
  <div class="tablewrap"><table><thead><tr><th class="nosort">Sıra</th><th class="nosort">Ad</th><th class="nosort">E-posta</th><th class="nosort">Mesai</th><th class="nosort">Durum</th><th class="nosort">Aktif</th><th class="nosort"></th></tr></thead><tbody>
    ${P.filter(p => p.active).map(p => `<tr data-p="${p.id}" style="cursor:default"><td><input type="number" class="ap-sort" value="${p.sort}" style="width:64px"></td><td><input type="text" class="ap-name" value="${esc(p.name)}"></td><td><input type="email" class="ap-mail" value="${esc(p.email || '')}" placeholder="ad@acrome.net"></td><td style="white-space:nowrap"><input type="time" class="ap-ws" value="${hm(p.work_start) || '09:00'}" aria-label="Mesai başlangıcı" style="width:96px"> – <input type="time" class="ap-we" value="${hm(p.work_end) || '18:00'}" aria-label="Mesai bitişi" style="width:96px"></td><td>${st(p)}</td>
      <td><input type="checkbox" class="ap-act" ${p.active ? 'checked' : ''}></td><td><button class="btn sm ap-save">Kaydet</button></td></tr>`).join('')}
    <tr style="cursor:default"><td><input type="number" id="apn-sort" value="${(P.filter(p => p.active).reduce((a, p) => Math.max(a, p.sort), 0) || 0) + 1}" style="width:64px"></td><td><input type="text" id="apn-name" placeholder="Yeni kişi adı"></td><td><input type="email" id="apn-mail" placeholder="ad@acrome.net"></td><td></td><td></td><td></td><td><button class="btn sm primary" id="apn-add">Ekle</button></td></tr>
  </tbody></table></div>
  <p class="note">Ayrılan birinin "Aktif" işaretini kaldırıp Kaydet'e basın: tablodan, hatırlatmalardan ve bu listeden çıkar; geçmiş daily notları ve raporları korunur.</p>
  ${P.some(p => !p.active) ? `<details class="mt"><summary>Ayrılan / pasif kişiler (${P.filter(p => !p.active).length}) · tabloda ve hatırlatmalarda görünmezler</summary>
    <div class="tablewrap mt"><table><tbody>${P.filter(p => !p.active).map(p => `<tr data-p="${p.id}" style="cursor:default"><td>${esc(p.name)}</td><td class="sub">${esc(p.email || '')}</td>
      <td style="white-space:nowrap;text-align:right"><button class="btn sm ap-on">Aktif yap</button> <button class="btn sm danger ap-del">Sil</button></td></tr>`).join('')}</tbody></table></div>
    <p class="note">Silmek kişinin daily notlarını ve yoklama kayıtlarını da kalıcı olarak siler; yalnız gizlemek için pasif bırakmak yeterli.</p></details>` : ''}`);
  qa('.ap-on').forEach(b => b.onclick = async () => { const { error } = await sb.from('att_people').update({ active:true }).eq('id', +b.closest('tr').dataset.p);
    if (error) return toast(dbErr(error), true); toast('Aktif yapıldı'); await loadAttToday(); viewAttPeople(); });
  qa('.ap-del').forEach(b => b.onclick = async () => { const id = +b.closest('tr').dataset.p;
    if (!b.dataset.ok) { const { count } = await sb.from('daily_notes').select('id', { count:'exact', head:true }).eq('person_id', id);
      b.dataset.ok = 1; b.textContent = `${count || 0} daily notuyla birlikte sil? Tekrar bas`; return; }
    const { error } = await sb.from('att_people').delete().eq('id', id); if (error) return toast(dbErr(error), true); toast('Kişi ve kayıtları silindi'); viewAttPeople(); });
  qa('.ap-save').forEach(b => b.onclick = async () => { const tr = b.closest('tr'), name = q('.ap-name', tr).value.trim(); if (!name) return toast('Ad girin', true);
    const { error } = await sb.from('att_people').update({ name, email:q('.ap-mail', tr).value.trim().toLowerCase() || null, sort:+q('.ap-sort', tr).value || 100, active:q('.ap-act', tr).checked, work_start:q('.ap-ws', tr).value || '09:00', work_end:q('.ap-we', tr).value || '18:00' }).eq('id', +tr.dataset.p);
    if (error) return toast(dbErr(error), true); toast('Kaydedildi'); await loadAttToday(); viewAttPeople(); });
  q('#apn-add').onclick = async () => { const name = q('#apn-name').value.trim(); if (!name) return toast('Ad girin', true);
    const { error } = await sb.from('att_people').insert({ name, email:q('#apn-mail').value.trim().toLowerCase() || null, sort:+q('#apn-sort').value || 100 });
    if (error) return toast(dbErr(error), true); toast('Eklendi'); await loadAttToday(); viewAttPeople(); };
}

// ---------------------------------------------------------------- DAILY NOTLARI (her gün kısa toplantı notu: yapılanlar / yapılacaklar)
const isWorkday = d => { const g = new Date(d + 'T00:00:00').getDay(); return g >= 1 && g <= 5; };
const workdayStep = (d, n) => { let x = d; do { x = addDays(x, n); } while (!isWorkday(x)); return x; };
const dailyState = { day:'', q:'' };
const dlyTxt = t => esc(t || '').replace(/\n/g, '<br>');
async function viewDaily(arg){
  if (arg && /^k\d+$/.test(arg)) return viewDailyPerson(+arg.slice(1));
  const s = dailyState, td = today();
  if (arg && /^\d{4}-\d{2}-\d{2}$/.test(arg)) s.day = arg;
  if (!s.day) s.day = isWorkday(td) ? td : workdayStep(td, -1);
  const day = s.day, prev = workdayStep(day, -1), week = mondayOf(day);
  const [pr, nr, pn, gr, ar] = await Promise.all([sb.from('att_people').select('*').order('sort').order('name'),
    sb.from('daily_notes').select('*').eq('day', day), sb.from('daily_notes').select('person_id,todo').eq('day', prev),
    sb.from('daily_goals').select('person_id,goal').eq('week', week), sb.from('att_days').select('person_id,code').eq('day', day)]);
  if (pr.error) return shell('daily', `<h1>Daily notları</h1><div class="empty">${esc(dbErr(pr.error))}</div>`);
  const all = pr.data || [], N = nr.data || [], PN = pn.data || [], G = gr.data || [], A = ar.data || [];
  const people = all.filter(p => p.active || N.some(n => n.person_id === p.id));
  const me = attMine(all), adm = can('admin'), canEd = pid => adm || pid === me;
  const note = pid => N.find(n => n.person_id === pid) || {}, prevTodo = pid => (PN.find(n => n.person_id === pid) || {}).todo || '';
  const goal = pid => (G.find(g => g.person_id === pid) || {}).goal || '', planC = pid => (A.find(a => a.person_id === pid) || {}).code || '';
  const dname = new Date(day + 'T00:00:00').toLocaleDateString('tr-TR', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
  const nFilled = people.filter(p => note(p.id).done || note(p.id).todo).length;
  shell('daily', `<div class="pagehead"><div><h1>Daily notları</h1><p class="lede">Günlük toplantının kısa notları: herkes kendi kartına dünü (yapılanlar) ve bugünü (yapılacaklar) yazar. Önceki günün "yapılacakları" kartta referans olarak görünür.</p></div>
    ${adm ? '<a class="btn" href="#/daily-aktar">Excel geçmişini aktar</a>' : ''}</div>
  <div class="toolbar"><div class="seg"><button type="button" id="dlp">← Önceki</button><button type="button" id="dlt" class="${day === td ? 'on' : ''}">Bugün</button><button type="button" id="dln">Sonraki →</button></div>
    <input type="date" id="dld" value="${day}" style="max-width:170px"><b style="text-transform:capitalize">${esc(dname)}</b><span class="sub">${nFilled}/${people.length} kişi yazdı</span>
    <form id="dlsf" style="margin-left:auto;display:flex;gap:6px"><input type="search" id="dlq" placeholder="Notlarda ara…" value="${esc(s.q)}" style="min-width:220px"><button class="btn">Ara</button></form></div>
  <div id="dlres"></div>
  <div class="dgrid">${people.map(p => { const n = note(p.id), ed = canEd(p.id), pc = planC(p.id);
    return `<section class="panel dcard${p.id === me ? ' mine' : ''}" data-p="${p.id}"><header><h2>${esc(p.name)}${p.id === me ? ' <span class="sub">(sen)</span>' : ''}</h2>${pc ? attBadge(pc) + `<span class="sub">${ATT[pc][2]}</span>` : ''}<a class="more" href="#/daily/k${p.id}">Geçmiş →</a></header>
      ${ed ? `<label class="dgoal">Haftalık hedef<input type="text" class="dl-goal" value="${esc(goal(p.id))}" placeholder="Bu haftanın hedefi"></label>` : goal(p.id) ? `<p class="dgoal sub"><b>Haftalık hedef:</b> ${esc(goal(p.id))}</p>` : ''}
      ${prevTodo(p.id) ? `<details class="dprev"${ed && !n.done ? ' open' : ''}><summary>Önceki günün yapılacakları (${fmtDM(prev)})</summary><div>${dlyTxt(prevTodo(p.id))}</div></details>` : ''}
      <div class="dfields">${ed ? `<label>Yapılanlar<textarea class="dl-done" rows="3" placeholder="Dün / bugün ne yapıldı">${esc(n.done || '')}</textarea></label>
        <label>Yapılacaklar<textarea class="dl-todo" rows="3" placeholder="Bugün / sıradaki işler">${esc(n.todo || '')}</textarea></label>`
        : `<div><div class="dlab">Yapılanlar</div>${n.done ? `<div>${dlyTxt(n.done)}</div>` : '<div class="sub">—</div>'}</div><div><div class="dlab">Yapılacaklar</div>${n.todo ? `<div>${dlyTxt(n.todo)}</div>` : '<div class="sub">—</div>'}</div>`}</div>
      <div class="dsave sub" aria-live="polite"></div></section>`; }).join('')}</div>`);
  const go = d => { s.day = d; viewDaily(); };
  q('#dlp').onclick = () => go(workdayStep(day, -1)); q('#dln').onclick = () => go(workdayStep(day, 1)); q('#dlt').onclick = () => go(isWorkday(td) ? td : workdayStep(td, -1));
  q('#dld').onchange = e => e.target.value && go(e.target.value);
  const saved = (card, ok) => { const el = q('.dsave', card); el.textContent = ok ? 'Kaydedildi ✓' : ''; if (ok) setTimeout(() => { if (el.isConnected) el.textContent = ''; }, 2500); };
  qa('.dcard').forEach(card => { const pid = +card.dataset.p;
    const saveNote = async () => { const done = q('.dl-done', card).value.trim() || null, todo = q('.dl-todo', card).value.trim() || null;
      const r = done || todo ? await sb.from('daily_notes').upsert({ person_id:pid, day, done, todo, updated_by:S.profile.id, updated_at:new Date().toISOString() }) : await sb.from('daily_notes').delete().eq('person_id', pid).eq('day', day);
      if (r.error) return toast(dbErr(r.error), true); saved(card, true); };
    if (q('.dl-done', card)) { q('.dl-done', card).onchange = saveNote; q('.dl-todo', card).onchange = saveNote; }
    if (q('.dl-goal', card)) q('.dl-goal', card).onchange = async e => { const v = e.target.value.trim();
      const r = v ? await sb.from('daily_goals').upsert({ person_id:pid, week, goal:v, updated_by:S.profile.id, updated_at:new Date().toISOString() }) : await sb.from('daily_goals').delete().eq('person_id', pid).eq('week', week);
      if (r.error) return toast(dbErr(r.error), true); saved(card, true); }; });
  const search = async () => { const term = q('#dlq').value.trim(); s.q = term; const box = q('#dlres');
    if (term.length < 2) { box.innerHTML = ''; return; }
    const t = term.replace(/[,()%*\\]/g, ' ').trim();
    const { data, error } = await sb.from('daily_notes').select('person_id,day,done,todo').or(`done.ilike.%${t}%,todo.ilike.%${t}%`).order('day', { ascending:false }).limit(80);
    if (error) { box.innerHTML = `<div class="empty">${esc(dbErr(error))}</div>`; return; }
    const nm = id => (all.find(p => p.id === id) || {}).name || '?', rx = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    const snip = x => { const i = (x || '').toLocaleLowerCase('tr').indexOf(t.toLocaleLowerCase('tr')); if (i < 0) return ''; const a = Math.max(0, i - 60);
      return (a ? '…' : '') + esc(x.slice(a, i + t.length + 80)).replace(rx, m => `<mark>${m}</mark>`) + '…'; };
    box.innerHTML = `<section class="panel" style="margin-bottom:16px"><div class="board-head"><h2 style="margin:0">"${esc(term)}" için ${data.length}${data.length === 80 ? '+' : ''} sonuç</h2><button type="button" class="linkbtn" id="dlrc">Kapat</button></div>
      ${data.length ? `<ul class="tlist">${data.map(r => `<li><a href="#/daily/${r.day}"><span class="tm"><b>${esc(nm(r.person_id))}</b> <span class="sub">${fmtD(r.day)}</span><span class="sub">${snip(r.done) || snip(r.todo)}</span></span></a></li>`).join('')}</ul>` : '<p class="note">Bulunamadı.</p>'}</section>`;
    q('#dlrc').onclick = () => { s.q = ''; q('#dlq').value = ''; box.innerHTML = ''; }; };
  q('#dlsf').onsubmit = e => { e.preventDefault(); search(); };
  if (s.q) search();
}

// bir kişinin haftalık geçmişi (Excel'deki düzen)
async function viewDailyPerson(pid, weeks = 12){
  const { data:pp } = await sb.from('att_people').select('*').eq('id', pid).maybeSingle();
  if (!pp) return shell('daily', '<h1>Kişi bulunamadı</h1><p><a href="#/daily">Daily notları</a></p>');
  const from = addDays(mondayOf(today()), -7 * (weeks - 1));
  const [nr, gr, cnt] = await Promise.all([fetchAll(() => sb.from('daily_notes').select('day,done,todo').eq('person_id', pid).gte('day', from).order('day', { ascending:false })),
    sb.from('daily_goals').select('week,goal').eq('person_id', pid).gte('week', from), sb.from('daily_notes').select('day', { count:'exact', head:true }).eq('person_id', pid)]);
  const N = nr.data || [], G = gr.data || [], total = cnt.count || 0;
  const wks = []; for (let w = mondayOf(today()); w >= from; w = addDays(w, -7)) wks.push(w);
  const nOf = d => N.find(n => n.day === d) || {}, gOf = w => (G.find(g => g.week === w) || {}).goal || '';
  const shown = wks.filter(w => gOf(w) || [0, 1, 2, 3, 4].some(i => { const n = nOf(addDays(w, i)); return n.done || n.todo; }));
  shell('daily', `<p><a href="#/daily">← Daily notları</a></p><div class="pagehead"><div><h1>${esc(pp.name)} · daily geçmişi</h1><p class="lede">Son ${weeks} hafta · toplam ${total} günlük not${pp.active ? '' : ' · ayrılmış / pasif'}</p></div></div>
  ${shown.length ? `<div class="tablewrap"><table class="dhist"><thead><tr><th class="nosort">Hafta</th>${ATT_DN.map(d => `<th class="nosort">${d}</th>`).join('')}</tr></thead><tbody>
    ${shown.map(w => `<tr style="cursor:default"><td><b>${fmtDM(w)}–${fmtDM(addDays(w, 4))}</b>${gOf(w) ? `<div class="sub">${esc(gOf(w))}</div>` : ''}</td>${[0, 1, 2, 3, 4].map(i => { const d = addDays(w, i), n = nOf(d);
      return `<td>${n.done ? `<div class="dlab">Yapılanlar</div><div>${dlyTxt(n.done)}</div>` : ''}${n.todo ? `<div class="dlab">Yapılacaklar</div><div>${dlyTxt(n.todo)}</div>` : ''}${!n.done && !n.todo ? '<span class="sub">·</span>' : ''}</td>`; }).join('')}</tr>`).join('')}
  </tbody></table></div>` : '<div class="empty">Bu dönemde not yok.</div>'}
  ${total > N.length ? `<p><button class="btn" id="dlmore">Daha eski haftalar</button></p>` : ''}`);
  q('#dlmore') && (q('#dlmore').onclick = () => viewDailyPerson(pid, weeks + 26));
}

// Excel geçmişini aktarma (yönetici)
function viewDailyImport(){
  if (!can('admin')) return viewDaily();
  shell('daily-aktar', `<p><a href="#/daily">← Daily notları</a></p><div class="pagehead"><div><h1>Daily geçmişini aktar</h1><p class="lede">DailyMeetings Excel'inden hazırlanan <b>acrome-daily-aktarim.json</b> dosyasını seçin. Sitede zaten yazılmış notların üzerine yazılmaz; ayrılmış kişiler pasif olarak eklenir. Tekrar çalıştırmak güvenlidir.</p></div></div>
  <section class="panel"><input type="file" id="dif" accept=".json,application/json"> <button class="btn primary" id="dib" disabled>Aktar</button><p class="note" id="dis"></p></section>`);
  let J = null;
  q('#dif').onchange = async e => { try { J = JSON.parse(await e.target.files[0].text()); q('#dis').textContent = `${(J.rows || []).length} kayıt, ${(J.people || []).length} yeni kişi okundu.`; q('#dib').disabled = false; } catch (err) { q('#dis').textContent = 'Dosya okunamadı: ' + err.message; } };
  q('#dib').onclick = async () => { const b = q('#dib'); b.disabled = true; let tot = { people:0, notes:0, goals:0 };
    for (let i = 0; i < J.rows.length; i += 400) { b.textContent = `Aktarılıyor… ${Math.min(i + 400, J.rows.length)}/${J.rows.length}`;
      const { data, error } = await sb.rpc('daily_admin_import', { j:{ people:i ? [] : J.people, rows:J.rows.slice(i, i + 400) } });
      if (error) { toast(dbErr(error), true); b.disabled = false; b.textContent = 'Aktar'; return; }
      tot = { people:tot.people + data.people, notes:tot.notes + data.notes, goals:tot.goals + data.goals }; }
    b.textContent = 'Bitti'; q('#dis').textContent = `${tot.notes} günlük not, ${tot.goals} haftalık hedef, ${tot.people} yeni kişi aktarıldı.`; toast('Aktarım tamamlandı'); };
}

// ---------------------------------------------------------------- KALİTE
// Menüyü yalnız Kalite ve Yönetici görür. Uygunsuzluk kaydını Personel dışındaki her rol açar ve okur; inceleme, faaliyet ve doğrulamayı Kalite doldurur.
const canQ = () => can('kalite', 'admin');
// Kalite kayıtları silinmez, gerekçeyle iptal edilir (q_cancel); kalıcı silme yalnız Yönetici.
function qCancel(btn, table, id, done){
  if (q('.qcx')) q('.qcx').remove();
  const b = document.createElement('div'); b.className = 'qcx'; b.innerHTML = '<label class="f">İptal gerekçesi<input type="text" maxlength="500"></label><div><button type="button" class="btn sm danger">İptal et</button> <button type="button" class="btn sm">Vazgeç</button></div>';
  btn.parentElement.append(b); const i = b.querySelector('input'), [ok, no] = b.querySelectorAll('button'); i.focus();
  b.onclick = e => e.stopPropagation(); i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } };
  no.onclick = () => b.remove();
  ok.onclick = async () => { if (i.value.trim().length < 5) return toast('İptal gerekçesini yazın', true); ok.disabled = true;
    const { error } = await sb.rpc('q_cancel', { p_table:table, p_id:id, p_reason:i.value.trim() }); if (error) { ok.disabled = false; return toast(dbErr(error), true); } toast('Kayıt iptal edildi'); done(); };
}
const qCancelNote = x => x.cancel_reason ? `<p class="banner">İptal edildi · ${esc(x.cancelled_by_name || '')} · ${fmtD(String(x.cancelled_at || '').slice(0, 10))} · Gerekçe: ${esc(x.cancel_reason)}</p>` : '';
const NCR_ST = { acik:'Açık', inceleme:'İncelemede', aksiyon:'Düzeltici faaliyette', dogrulama:'Doğrulamada', kapali:'Kapandı', iptal:'İptal' };
const NCR_OPEN = ['acik', 'inceleme', 'aksiyon', 'dogrulama'];
const NCR_SRC = { rma:'RMA', motor_test:'Motor testi', pcb_log:'PCB takip kaydı', purchase:'Alım', giris_kontrol:'Giriş kontrol', uretim:'Üretim', ic_tetkik:'İç tetkik', musteri:'Müşteri bildirimi', tedarikci:'Tedarikçi', diger:'Diğer' };
const NCR_CTRL = ['Giriş muayenesi %100', 'Örneklemeli muayene', 'Kaynağında denetim', 'İlk ürün muayenesi', 'Tedarikçi sertifikası (CoC)', 'Fonksiyon testi', 'Süreç içi kontrol', 'Müşteri bildirimi', 'Kontrol yok'];
const NCR_UNIT = ['Mekanik montaj', 'Elektronik', 'Yazılım / test', 'Tasarım', 'Tedarik ve giriş kontrol', 'Paketleme / sevkiyat', 'Destek / RMA'];
const NCR_SEV = { kritik:'Kritik', major:'Majör', minor:'Minör' };
const RCA_F = { '5 Neden':['1. Neden?', '2. Neden?', '3. Neden?', '4. Neden?', '5. Neden?'], 'Balık kılçığı':['İnsan', 'Makine / ekipman', 'Malzeme', 'Yöntem', 'Ölçüm', 'Ortam'] };
const NCR_MRB = { yeniden_isleme:'Yeniden işleme', tamir:'Tamir', sartli_kabul:'Şartlı kabul', iade:'Tedarikçiye iade', hurda:'Hurda' };
const SUP_APP = { onayli:'Onaylı', sartli:'Şartlı onaylı', aday:'Aday', onaysiz:'Onaysız' };
const supAppPill = a => a ? `<span class="pill qp-${a}">${SUP_APP[a] || esc(a)}</span>` : '';
const ncrPill = st => `<span class="pill ${st === 'kapali' ? 'rp-done' : st === 'iptal' ? 'st-archived' : st === 'dogrulama' ? 'rp-in' : 'rp-out'}">${NCR_ST[st] || esc(st)}</span>`;
const ncrSrcLink = n => { const t = esc(NCR_SRC[n.source_kind] || '') + (n.source_ref ? ' · ' + esc(n.source_ref) : ''), h = { rma:'#/rma/' + n.source_id, purchase:'#/alimlar/' + n.source_id, motor_test:'#/motor-test', pcb_log:'#/pcb/takip' }[n.source_kind];
  return n.source_id && h ? `<a href="${h}" class="stopprop">${t}</a>` : t; };
// kaynak sayfalardaki hızlı tuş ve o kaynağa bağlı kayıtlar
const ncrBtn = (kind, id, cls) => `<a ${cls ? `class="${cls}"` : 'style="white-space:nowrap"'} href="#/uygunsuzluk-yeni/${kind}-${id}">Uygunsuzluk aç</a>`;
async function ncrLinked(kind, id){ const { data } = await sb.from('ncr').select('id,no,status').eq('source_kind', kind).eq('source_id', id).order('id'); return data || []; }
const ncrChips = L => L.length ? `<p class="qchips">${L.map(n => `<a href="#/uygunsuzluk/${n.id}"><span class="mono">${esc(n.no)}</span> · ${NCR_ST[n.status] || ''}</a>`).join('')}</p>` : '';
async function kysPNames(){ if (!S.kysPN) { const { data } = await sb.rpc('kys_project_names'); S.kysPN = data || []; } return S.kysPN; }
const kysPN = id => (S.kysPN || []).find(p => p.id === id);
// Bugün kalite kutuları için; menüdeki açık uygunsuzluk sayısını da günceller
async function loadQToday(){
  const get = p => p.then(r => r.data || [], () => []), me = S.profile.id, isQ = canQ();
  const [N, D, F, K] = await Promise.all([get(sb.from('ncr').select('id,no,title,status,action_due,responsible_id,action_owner_id').in('status', NCR_OPEN).order('opened_at')),
    isQ ? get(sb.from('q_devices').select('id,code,name,status,cal_required,last_cal_date,next_cal_date').eq('cal_required', true).eq('status', 'kullanimda')) : [],
    isQ ? get(sb.from('kys_records').select('id,code,record_no,label,updated_at').eq('kind', 'form').eq('status', 'İncelemede').order('updated_at')) : [],
    canKpi() ? get(sb.from('q_kpis').select('id,code,indicator,next_due,owner_id').eq('active', true).lt('next_due', today()).order('next_due')) : []]);
  if (isQ) S.ncrOpen = N.length;
  S.qT = { N: isQ ? N : N.filter(n => n.responsible_id === me || n.action_owner_id === me), D: D.filter(d => !['', 'ok-txt'].includes(devCal(d)[1])), F, K: isQ ? K : K.filter(k => k.owner_id === me) };
}
async function loadNcrCount(){ const { count } = await sb.from('ncr').select('id', { count:'exact', head:true }).in('status', NCR_OPEN); S.ncrOpen = count || 0; }
async function ncrPreset(arg){
  const pm = /^proje-(\d+)$/.exec(arg || ''); if (pm) return { project_id:+pm[1] };
  const m = /^(rma|motor_test|pcb_log|purchase)-(\d+)$/.exec(arg || ''); if (!m) return {};
  const k = m[1], id = +m[2], cut = t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (k === 'rma') { if (!S.rmas) await loadRma(); const r = (S.rmas || []).find(x => x.id === id); if (!r) return {};
    return { source_kind:k, source_id:id, source_ref:r.code, title:cut(`${r.code}: ${r.fault_reported || r.failed_component || 'müşteri arıza bildirimi'}`), description:[r.fault_reported, r.diagnosis].filter(Boolean).join('\n\n') || null,
      product:r.product ? prodName(r.product) : null, item_ident:[r.serial_no, r.failed_component].filter(Boolean).join(' · ') || null, root_cause:r.root_cause || null, control_method:'Müşteri bildirimi' }; }
  const { data:r } = await sb.from({ motor_test:'motor_tests', pcb_log:'pcb_log', purchase:'purchases' }[k]).select('*').eq('id', id).maybeSingle(); if (!r) return {};
  if (k === 'motor_test') return { source_kind:k, source_id:id, source_ref:r.barcode, title:cut(`Motor testi ${r.barcode || ''}: ${r.result || ''}${r.note ? ' · ' + r.note : ''}`), description:r.note,
    product:[r.motor_type, r.stroke, r.force].filter(Boolean).join(' · ') || null, item_ident:r.barcode ? 'Barkod ' + r.barcode : null, control_method:'Fonksiyon testi' };
  if (k === 'pcb_log') return { source_kind:k, source_id:id, source_ref:r.no, title:cut(`${r.pcb || 'Kart'} ${r.version || ''}: ${r.reason || ''}${r.note ? ' · ' + r.note : ''}`), description:r.note, product:r.pcb,
    item_ident:[r.pcb, r.version, r.no && 'kayıt ' + r.no].filter(Boolean).join(' · ') || null, control_method:'Süreç içi kontrol' };
  const gi = r.inspection_status && r.inspection_status !== 'bekliyor' ? (await sb.from('purchase_inspections').select('note,deviation_note').eq('purchase_id', id).is('voided_at', null).maybeSingle()).data : null;
  return { source_kind:k, source_id:id, source_ref:'Alım #' + id, title:cut('Alım: ' + (r.item_name || '')), description:gi ? [gi.deviation_note, gi.note].filter(Boolean).join(String.fromCharCode(10, 10)) || null : null, product:r.project || null, item_ident:r.item_name, qty:r.qty, supplier_id:r.supplier_id || null, control_method:gi ? 'Giriş kontrolü' : null };
}

const ncrState = { st:'open', q:'', p:'' };
async function viewNcrList(){
  if (yOn('uygunsuzluk')) return yNcr();
  const [{ data, error }] = await Promise.all([fetchAll(() => sb.from('ncr').select('*').order('id', { ascending:false })), loadStock(), kysPNames()]);
  const R = data || [], T = today(), late = n => NCR_OPEN.includes(n.status) && n.action_due && !n.action_done_at && n.action_due < T, st = ncrState;
  S.ncrOpen = R.filter(n => NCR_OPEN.includes(n.status)).length;
  shell('uygunsuzluk', `<div class="pagehead"><div><h1>Uygunsuzluklar</h1><p class="lede">Her kayıt tekil numara alır (NCR-yıl-sıra). RMA, motor testi, PCB takip kaydı ve alım sayfalarındaki "Uygunsuzluk aç" tuşu kaydı kaynağına bağlar. Kayıt, düzeltici faaliyetin etkinliği doğrulanmadan kapatılamaz.</p></div><a class="btn primary" href="#/uygunsuzluk-yeni">Yeni kayıt</a></div>
  ${error ? `<div class="empty">${esc(dbErr(error))}</div>` : `<div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    <div class="kpi"><div class="v">${S.ncrOpen}</div><div class="l">Açık kayıt</div></div>
    <div class="kpi ${R.some(late) ? 'alert' : ''}"><div class="v">${R.filter(late).length}</div><div class="l">Faaliyet termini geçen</div></div>
    <div class="kpi"><div class="v">${R.filter(n => n.status === 'dogrulama').length}</div><div class="l">Doğrulama bekleyen</div></div>
    <div class="kpi"><div class="v">${R.filter(n => n.status === 'kapali').length}</div><div class="l">Kapanan</div></div></div>
  <div class="toolbar"><div class="seg" id="nst">${[['open', 'Açık'], ['kapali', 'Kapanan'], ['all', 'Tümü']].map(([k, l]) => `<button data-s="${k}" class="${st.st === k ? 'on' : ''}">${l}</button>`).join('')}</div>${S.kysPN.length ? `<select id="np" aria-label="Proje"><option value="">Tüm projeler</option>${S.kysPN.map(p => `<option value="${p.id}" ${String(st.p) === String(p.id) ? 'selected' : ''}>${esc(p.code + ' · ' + p.tag)}</option>`).join('')}</select>` : ''}<input type="search" id="nq" value="${esc(st.q)}" placeholder="Ara: numara, konu, ürün, tedarikçi…"></div>
  <div class="tablewrap" id="ntbl"></div>`}`);
  if (error) return;
  const draw = () => { const ql = st.q.trim().toLocaleLowerCase('tr');
    const r = R.filter(n => (st.st === 'all' || (st.st === 'open' ? NCR_OPEN.includes(n.status) : n.status === 'kapali')) && (!st.p || n.project_id === +st.p) && (!ql || [n.no, n.title, n.product, n.item_ident, n.source_ref, supName(n.supplier_id), n.responsible].join(' ').toLocaleLowerCase('tr').includes(ql)));
    q('#ntbl').innerHTML = r.length ? `<table><thead><tr><th class="nosort">No</th><th class="nosort">Tarih</th><th class="nosort">Konu</th><th class="nosort">Kaynak</th><th class="nosort">Tedarikçi</th><th class="nosort">Sorumlu</th><th class="nosort">Faaliyet termini</th><th class="nosort">Durum</th></tr></thead><tbody>${r.map(n => `<tr data-n="${n.id}"><td class="mono" style="white-space:nowrap">${esc(n.no)}</td><td style="white-space:nowrap">${fmtD(n.opened_at)}</td><td><b style="font-weight:600">${esc(n.title)}</b>${n.severity === 'kritik' ? ' <span class="pill qp-onaysiz">Kritik</span>' : ''}${n.project_id || n.product || n.item_ident ? `<div class="sub">${esc([(kysPN(n.project_id) || {}).code, n.product, n.item_ident].filter(Boolean).join(' · '))}</div>` : ''}</td><td class="sub">${ncrSrcLink(n)}</td><td>${esc(supName(n.supplier_id))}</td><td>${esc(n.responsible || '')}</td><td style="white-space:nowrap">${n.action_due ? `<span class="${late(n) ? 'late-txt' : ''}">${fmtD(n.action_due)}</span>` : ''}</td><td>${ncrPill(n.status)}</td></tr>`).join('')}</tbody><tfoot><tr class="tfoot"><td colspan="8">${r.length} kayıt</td></tr></tfoot></table>` : `<div class="empty">${R.length ? 'Bu süzgeçte kayıt yok.' : 'Henüz uygunsuzluk kaydı açılmadı.'}</div>`;
    rowNav('#ntbl tr[data-n]', 'n', 'uygunsuzluk'); };
  draw();
  qa('#nst button').forEach(b => b.onclick = () => { st.st = b.dataset.s; qa('#nst button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  q('#nq').oninput = e => { st.q = e.target.value; draw(); };
  q('#np') && (q('#np').onchange = e => { st.p = e.target.value; draw(); });
}

const rcaParse = t => Object.fromEntries(String(t || '').split('\n').map(l => { const i = l.indexOf(': '); return i > 0 ? [l.slice(0, i), l.slice(i + 2)] : null; }).filter(Boolean));
const rcaBox = (method, text) => RCA_F[method] ? (p => RCA_F[method].map(l => `<label class="f">${l}<input type="text" data-rca="${esc(l)}" value="${esc(p[l] || '')}" maxlength="900"></label>`).join(''))(rcaParse(text))
  : `<label class="f">Analiz<textarea data-rca="" rows="5">${esc(text || '')}</textarea></label>`;
async function viewNcr(id, arg){
  await Promise.all([loadStock(), kysPNames()]);
  let n;
  if (id) { n = (await sb.from('ncr').select('*').eq('id', id).maybeSingle()).data; if (!n) return shell('uygunsuzluk', `<h1>Kayıt bulunamadı</h1><p><a href="#/uygunsuzluk">Uygunsuzluklara dön</a></p>`); }
  else n = { status:'acik', source_kind:'diger', opened_at:today(), detected_by:S.profile.full_name || '', ...(await ncrPreset(arg)) };
  const ed = canQ(), basic = ed || !id;
  const ppl = ((await sb.from('att_people').select('name').eq('active', true).order('sort').order('name')).data || []).map(p => p.name);
  const v = k => esc(n[k] ?? '');
  const tx = (k, l, hint, t, list) => `<label class="f">${l}${hint ? ` <span class="hint">${hint}</span>` : ''}<input type="${t || 'text'}" ${t === 'number' ? 'step="any" min="0"' : ''} name="${k}" value="${v(k)}" ${list ? `list="${list}"` : ''}></label>`;
  const ta = (k, l, rows, hint) => `<label class="f">${l}${hint ? ` <span class="hint">${hint}</span>` : ''}<textarea name="${k}" rows="${rows || 3}">${v(k)}</textarea></label>`;
  const opt = (o, val, blank) => `${blank !== undefined ? `<option value="">${blank}</option>` : ''}${(Array.isArray(o) ? o.map(x => Array.isArray(x) ? x : [x, x]) : Object.entries(o)).map(([k, l]) => `<option value="${esc(k)}" ${String(val ?? '') === String(k) ? 'selected' : ''}>${esc(l)}</option>`).join('')}`;
  const sups = (S.suppliers || []).filter(s => s.kind !== 'kargo'), pe = await people().catch(() => []);
  // kişi seçimi bildirim ve e-posta için; eski metin sütunu ad olarak da yazılır, kişiye bağlı olmayan eski metin korunur
  const psel = (k, l) => `<label class="f">${l}<select name="${k}_id">${opt(pe.map(p => [p.id, p.name]), n[k + '_id'], '—')}</select>${n[k] && !n[k + '_id'] ? `<span class="sub">Eski kayıt: ${esc(n[k])}</span>` : ''}</label>`;
  shell('uygunsuzluk', `<p><a href="#/uygunsuzluk">← Uygunsuzluklar</a></p>
  <div class="pagehead"><div><h1>${id ? `<span class="mono">${esc(n.no)}</span> ${esc(n.title)}` : 'Yeni uygunsuzluk kaydı'}</h1>
    <p class="lede">${n.source_id || n.source_kind !== 'diger' ? 'Kaynak: ' + ncrSrcLink(n) : 'Kayıt numarası kaydedince verilir.'}${id ? ` · açan ${esc(n.created_by_name || '—')} · ${fmtD(n.opened_at)}` : ''}${n.closed_at ? ` · kapandı ${fmtD(n.closed_at)}` : ''}</p></div>
    <div style="display:flex;gap:8px;align-items:center">${id ? ncrPill(n.status) : ''}${id && ed && !['kapali', 'iptal'].includes(n.status) ? '<button class="btn" id="ncan">İptal et</button>' : ''}${id && can('admin') ? '<button class="btn danger" id="ndel">Sil</button>' : ''}</div></div>
  ${n.status === 'iptal' ? qCancelNote(n) : ''}
  ${id && !ed ? '<p class="note" style="margin-top:0">İnceleme, düzeltici faaliyet ve doğrulama alanlarını Kalite rolü doldurur.</p>' : ''}
  <form id="nf" class="fs" novalidate>
    <fieldset ${basic ? '' : 'disabled'} class="plainfs"><h2>Uygunsuzluğun tanımı</h2>
      <div class="row r4"><label class="f" style="grid-column:span 2">Konu<input type="text" name="title" maxlength="200" value="${v('title')}" required></label>${tx('opened_at', 'Tespit tarihi', '', 'date')}<label class="f">Kaynak<select name="source_kind" ${n.source_id ? 'disabled' : ''}>${opt(NCR_SRC, n.source_kind)}</select></label></div>
      <div class="row r4"><label class="f">Proje<select name="project_id">${opt(S.kysPN.filter(p => p.status === 'aktif' || p.id === n.project_id).map(p => [p.id, p.code + ' · ' + p.tag]), n.project_id, '—')}</select></label>${tx('product', 'Ürün')}<label class="f">Uygunsuz ürünün kimliği <span class="hint">parça, kart, seri ya da parti no</span><input type="text" name="item_ident" maxlength="200" value="${v('item_ident')}"></label>${tx('qty', 'Adet', '', 'number')}</div>
      <div class="row r4"><label class="f" style="grid-column:span 2">Ayrıştırma <span class="hint">nerede bekletiliyor, etiket</span><input type="text" name="hold_location" maxlength="200" value="${v('hold_location')}"></label>
        <label class="f">Tedarikçi<select name="supplier_id">${opt(sups.map(s => [s.id, s.name]), n.supplier_id, '—')}</select></label>
        <label class="f">Kontrol yöntemi<select name="control_method">${opt(NCR_CTRL.includes(n.control_method) || !n.control_method ? NCR_CTRL : [...NCR_CTRL, n.control_method], n.control_method, '—')}</select></label></div>
      <div class="row r4"><label class="f">Birim<select name="unit">${opt(NCR_UNIT, n.unit, '—')}</select></label><label class="f">Önem derecesi<select name="severity">${opt(NCR_SEV, n.severity, '—')}</select></label>${tx('label_no', 'Etiket no')}<label class="f">Karantina alanına alındı<select name="quarantined">${opt({ true:'Evet', false:'Hayır' }, n.quarantined == null ? '' : String(n.quarantined), '—')}</select></label></div>
      <div class="row r2">${ta('description', 'Bulgu', 3, 'ne görüldü, ölçüm ya da gözlem')}${ta('requirement', 'Şart', 3, 'şartname, çizim, kabul kriteri')}</div>
      <div class="row r4">${tx('detected_by', 'Tespit eden', '', 'text', 'qppl')}<div style="grid-column:span 3">${ta('other_lots', 'Etkilenebilecek diğer ürün / parti taraması', 2)}</div></div></fieldset>
    <fieldset ${ed ? '' : 'disabled'} class="plainfs"><h2>Sorumluluk ve hemen alınan önlem</h2>
      <div class="row r4">${psel('responsible', 'Sorumlu')}<label class="f">Durum<select name="status">${opt(Object.entries(NCR_ST).filter(([k]) => k !== 'iptal' || n.status === 'iptal'), n.status)}</select></label><div style="grid-column:span 2">${ta('containment', 'Hemen alınan önlem', 2)}</div></div>
      <h2>MRB kararı</h2>
      <div class="row r4">${tx('mrb_date', 'MRB tarihi', '', 'date')}<label class="f">Karar<select name="mrb_type">${opt(NCR_MRB, n.mrb_type, '—')}</select></label><label class="f">Karar yetkilisi / MRB üyeleri<input type="text" name="mrb_members" maxlength="300" value="${v('mrb_members')}"></label><label class="f">Müşteri yazılı onayı<select name="customer_approval">${opt({ false:'Gerekmiyor', true:'Gerekli' }, n.customer_approval == null ? '' : String(n.customer_approval), '—')}</select></label></div>
      <div class="row r2">${ta('mrb_decision', 'Gerekçe ve talimat', 2)}<div>${tx('customer_approval_ref', 'Müşteri onay yazısı', 'tarih / ek')}<label class="f">Müşteriye rapor<select name="customer_report">${opt({ false:'Gerekmiyor', true:'Gerekli' }, n.customer_report == null ? '' : String(n.customer_report), '—')}</select></label></div></div>
      <h2>Kök neden analizi</h2>
      <div class="row r4"><label class="f">Yöntem<select name="rca_method">${opt([...Object.keys(RCA_F), '8D', ['Diğer', 'Beyin fırtınası / diğer (ön çalışma)']], n.rca_method, '—')}</select></label><div style="grid-column:span 3" id="rcabox">${n.rca_method ? rcaBox(n.rca_method, n.rca_text) : '<p class="note" style="margin:0">Yöntem seçince analiz alanları açılır.</p>'}</div></div>
      ${ta('root_cause', 'Belirlenen kök neden', 2)}
      <h2>Düzeltici faaliyet</h2>
      <div class="row r4"><div style="grid-column:span 4">${ta('corrective_action', 'Faaliyet', 3)}</div></div>
      <div class="row r4">${psel('action_owner', 'Faaliyet sorumlusu')}${tx('action_due', 'Termin', '', 'date')}${tx('action_done_at', 'Tamamlanma tarihi', '', 'date')}<span></span></div>
      <h2>Doğrulama ve kapanış</h2>
      <div class="row r4"><div style="grid-column:span 2">${ta('verify_method', 'Doğrulama nasıl yapıldı', 2, 'tekrar test, kontrol, izleme süresi')}</div><label class="f">Sonuç<select name="verify_result">${opt({ etkin:'Etkin', etkin_degil:'Etkin değil' }, n.verify_result, '—')}</select></label><div>${tx('verified_by', 'Doğrulayan', '', 'text', 'qppl')}${tx('verified_at', 'Doğrulama tarihi', '', 'date')}</div></div>
      <p class="note">Kayıt "Kapandı" yapılırken 5 Neden ya da Balık kılçığı analizi, doğrulayan, doğrulama tarihi ve "Etkin" sonucu aranır.</p></fieldset>
    ${basic ? `<p><button class="btn primary">${id ? 'Kaydet' : 'Kaydı aç'}</button></p>` : ''}</form>
  <datalist id="qppl">${ppl.map(p => `<option value="${esc(p)}">`).join('')}</datalist>`);
  const f = q('#nf'), el = k => f.elements[k], g = k => el(k).value.trim() || null, tri = k => el(k).value === '' ? null : el(k).value === 'true';
  const pname = k => { const i = el(k + '_id').value; return i ? (pe.find(p => p.id === i) || {}).name || null : n[k + '_id'] ? null : n[k] || null; };
  el('rca_method').onchange = () => { const t = qa('[data-rca]', f).map(x => x.value.trim()).filter(Boolean).join(' · '); q('#rcabox').innerHTML = el('rca_method').value ? rcaBox(el('rca_method').value, RCA_F[el('rca_method').value] ? '' : t) + (RCA_F[el('rca_method').value] && t ? `<p class="note">Önceki analiz metni (kaydedince silinir, gerekeni yukarıdaki alanlara taşıyın): ${esc(t)}</p>` : '') : ''; };
  f.onsubmit = e => { e.preventDefault(); return busy(e, async () => {
    if (!g('title') || g('title').length < 3) return toast('Konu girin', true);
    const o = { title:g('title'), opened_at:g('opened_at') || today(), source_kind:el('source_kind').value, description:g('description'), product:g('product'), item_ident:g('item_ident'), qty:num0(g('qty')), hold_location:g('hold_location'),
      supplier_id:el('supplier_id').value ? +el('supplier_id').value : null, project_id:el('project_id').value ? +el('project_id').value : null, control_method:g('control_method'), detected_by:g('detected_by'),
      unit:g('unit'), severity:g('severity'), label_no:g('label_no'), quarantined:tri('quarantined'), requirement:g('requirement'), other_lots:g('other_lots') };
    if (!id) Object.assign(o, { source_id:n.source_id || null, source_ref:n.source_ref || null });
    if (ed) { const m = el('rca_method').value || null, rc = qa('[data-rca]', f);
      Object.assign(o, { status:el('status').value, responsible:pname('responsible'), responsible_id:el('responsible_id').value || null, containment:g('containment'), rca_method:m, root_cause:g('root_cause'),
        mrb_date:g('mrb_date'), mrb_members:g('mrb_members'), mrb_type:el('mrb_type').value || null, mrb_decision:g('mrb_decision'), customer_approval:tri('customer_approval'), customer_approval_ref:g('customer_approval_ref'), customer_report:tri('customer_report'),
        rca_text:(RCA_F[m] ? rc.filter(x => x.value.trim()).map(x => `${x.dataset.rca}: ${x.value.trim()}`).join('\n') : rc.map(x => x.value.trim()).join('\n')) || null,
        corrective_action:g('corrective_action'), action_owner:pname('action_owner'), action_owner_id:el('action_owner_id').value || null, action_due:g('action_due'), action_done_at:g('action_done_at'),
        verify_method:g('verify_method'), verify_result:g('verify_result'), verified_by:g('verified_by'), verified_at:g('verified_at') }); }
    const r = id ? await sb.from('ncr').update(o).eq('id', id).select('id,no') : await sb.from('ncr').insert(o).select('id,no');
    if (r.error) return toast(dbErr(r.error).replace(/^.*?Kapatmak/, 'Kapatmak'), true);
    if (!r.data || !r.data.length) return toast('Bu kaydı değiştirme yetkin yok', true);
    toast(id ? 'Kaydedildi' : r.data[0].no + ' açıldı'); loadNcrCount().catch(() => {});
    if (id) viewNcr(id); else location.hash = '#/uygunsuzluk/' + r.data[0].id; }); };
  q('#ncan') && (q('#ncan').onclick = e => qCancel(e.currentTarget, 'ncr', id, () => viewNcr(id)));
  q('#ndel') && (q('#ndel').onclick = async () => { if (!confirmTwice(q('#ndel'), 'Emin misin? Tekrar bas')) return;
    const { error } = await sb.from('ncr').delete().eq('id', id); if (error) return toast(dbErr(error), true); toast('Silindi'); location.hash = '#/uygunsuzluk'; });
}

// ---------------------------------------------------------------- KALİBRASYON
const DEV_ST = { kullanimda:'Kullanımda', kalibrasyonda:'Kalibrasyonda', kullanim_disi:'Kullanım dışı' };
const devCal = d => { const T = today();
  return !d.cal_required ? ['Kalibrasyon gerekmez', ''] : !d.last_cal_date ? ['Kalibrasyon kaydı yok', 'amber-txt'] : !d.next_cal_date ? ['Sonraki tarih girilmemiş', 'amber-txt']
    : d.next_cal_date < T ? ['Süresi geçti', 'late-txt'] : d.next_cal_date <= addDays(T, 30) ? ['30 gün içinde doluyor', 'amber-txt'] : ['Geçerli', 'ok-txt']; };
async function viewDevices(){
  const { data, error } = await sb.from('q_devices').select('*').order('code', { nullsFirst:false }).order('name');
  const R = data || [], ed = canQ(), bad = d => ['late-txt', 'amber-txt'].includes(devCal(d)[1]);
  shell('kalibrasyon', `<div class="pagehead"><div><h1>Kalibrasyon</h1><p class="lede">Tasarım, üretim ve kabul muayenesinde kullanılan ölçü aletlerinin envanteri ve kalibrasyon durumu.</p></div>${ed ? '<a class="btn primary" href="#/kalibrasyon/yeni">Yeni cihaz</a>' : ''}</div>
  ${error ? `<div class="empty">${esc(dbErr(error))}</div>` : `<div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
    <div class="kpi"><div class="v">${R.length}</div><div class="l">Kayıtlı cihaz</div></div>
    <div class="kpi"><div class="v">${R.filter(d => devCal(d)[1] === 'ok-txt').length}</div><div class="l">Kalibrasyonu geçerli</div></div>
    <div class="kpi ${R.some(bad) ? 'alert' : ''}"><div class="v">${R.filter(bad).length}</div><div class="l">Kaydı yok, süresi geçmiş ya da dolmak üzere</div></div></div>
  <div class="tablewrap">${R.length ? `<table><thead><tr><th class="nosort">Kod</th><th class="nosort">Cihaz</th><th class="nosort">Seri no</th><th class="nosort">Kullanıldığı yer</th><th class="nosort">Son kalibrasyon</th><th class="nosort">Sonraki</th><th class="nosort">Hizmet sağlayıcı</th><th class="nosort">Durum</th></tr></thead><tbody>${R.map(d => { const c = devCal(d);
    return `<tr data-d="${d.id}"><td class="mono">${esc(d.code || '')}</td><td><b style="font-weight:600">${esc(d.name)}</b><div class="sub">${esc([d.brand, d.model].filter(Boolean).join(' '))}</div></td><td class="mono">${esc(d.serial_no || '')}</td><td class="sub">${esc([d.used_in, d.location].filter(Boolean).join(' · '))}</td><td style="white-space:nowrap">${d.last_cal_date ? fmtD(d.last_cal_date) : ''}${d.cert_no ? `<div class="sub">${esc(d.cert_no)}</div>` : ''}</td><td style="white-space:nowrap">${d.next_cal_date ? fmtD(d.next_cal_date) : ''}</td><td>${esc(d.cal_provider || '')}${d.accredited != null ? `<div class="sub">${d.accredited ? 'akredite / üretici' : 'akredite değil'}</div>` : ''}</td><td><b class="${c[1]}" style="font-weight:600">${c[0]}</b>${d.status !== 'kullanimda' ? `<div class="sub">${DEV_ST[d.status]}</div>` : ''}</td></tr>`; }).join('')}</tbody></table>` : '<div class="empty">Henüz cihaz kaydı yok.</div>'}</div>`}`);
  rowNav('tr[data-d]', 'd', 'kalibrasyon');
}
async function viewDevice(id){
  const ppl = await people().catch(() => []);
  const d = id ? (await sb.from('q_devices').select('*').eq('id', id).maybeSingle()).data : { cal_required:true, status:'kullanimda' };
  if (!d) return shell('kalibrasyon', `<h1>Cihaz bulunamadı</h1><p><a href="#/kalibrasyon">Kalibrasyona dön</a></p>`);
  const ed = canQ(), v = k => esc(d[k] ?? ''), c = id ? devCal(d) : null;
  const tx = (k, l, hint, t) => `<label class="f">${l}${hint ? ` <span class="hint">${hint}</span>` : ''}<input type="${t || 'text'}" name="${k}" value="${v(k)}"></label>`;
  shell('kalibrasyon', `<p><a href="#/kalibrasyon">← Kalibrasyon</a></p><div class="pagehead"><div><h1>${id ? esc(d.name) : 'Yeni cihaz'}</h1>${c ? `<p class="lede"><b class="${c[1]}">${c[0]}</b>${d.updated_by_name ? ` · son değişiklik ${esc(d.updated_by_name)}, ${fmtDT(d.updated_at)}` : ''}</p>` : ''}</div><div style="display:flex;gap:8px;align-items:center">${id && ed && !(d.status === 'kullanim_disi' && d.cancel_reason) ? '<button class="btn" id="dcan">İptal et</button>' : ''}${id && can('admin') ? '<button class="btn danger" id="ddel">Sil</button>' : ''}</div></div>${d.status === 'kullanim_disi' ? qCancelNote(d) : ''}
  <form id="df" class="fs" novalidate><fieldset ${ed ? '' : 'disabled'} class="plainfs">
    <div class="row r4">${tx('code', 'Kod', 'ör. OA-001')}<label class="f" style="grid-column:span 2">Cihaz adı<input type="text" name="name" value="${v('name')}"></label><label class="f">Durum${stkSel('status', DEV_ST, d.status)}</label></div>
    <div class="row r4">${tx('brand', 'Marka')}${tx('model', 'Model')}${tx('serial_no', 'Seri no')}${tx('location', 'Bulunduğu yer')}</div>
    <div class="row r4"><label class="f" style="grid-column:span 2">Kullanıldığı yer <span class="hint">tasarım, üretim, kabul muayenesi</span><input type="text" name="used_in" value="${v('used_in')}"></label><label class="f">Kalibrasyon gerekli${stkSel('cal_required', { true:'Evet', false:'Hayır' }, String(d.cal_required !== false))}</label>${tx('cal_period_months', 'Periyot (ay)', '', 'number')}</div>
    <div class="row r4">${tx('last_cal_date', 'Son kalibrasyon', '', 'date')}${tx('next_cal_date', 'Sonraki kalibrasyon', 'boşsa periyottan hesaplanır', 'date')}${tx('cert_no', 'Sertifika no')}${tx('cert_link', 'Sertifika bağlantısı')}</div>
    <div class="row r4"><label class="f" style="grid-column:span 2">Hizmet sağlayıcı<input type="text" name="cal_provider" value="${v('cal_provider')}"></label><label class="f">Akredite laboratuvar ya da üretici${stkSel('accredited', { true:'Evet', false:'Hayır' }, d.accredited == null ? '' : String(d.accredited), '—')}</label><label class="f">Sorumlu <span class="hint">kalibrasyon e-postası</span><select name="owner_id"><option value="">— (Kalite + Yönetici)</option>${ppl.map(p => `<option value="${p.id}" ${d.owner_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></div>
    <label class="f">Not<textarea name="notes" rows="2">${v('notes')}</textarea></label>
    ${ed ? '<p><button class="btn primary">Kaydet</button></p>' : ''}</fieldset></form>`);
  q('#df').onsubmit = e => { e.preventDefault(); return busy(e, async () => { const f = e.target, g = k => f.elements[k].value.trim() || null;
    if (!g('name')) return toast('Cihaz adı girin', true);
    const o = { code:g('code') ? g('code').toUpperCase() : null, name:g('name'), status:f.elements.status.value, brand:g('brand'), model:g('model'), serial_no:g('serial_no'), location:g('location'), used_in:g('used_in'),
      cal_required:f.elements.cal_required.value === 'true', cal_period_months:num0(g('cal_period_months')), last_cal_date:g('last_cal_date'), next_cal_date:g('next_cal_date'), cert_no:g('cert_no'), cert_link:normUrl(g('cert_link')),
      cal_provider:g('cal_provider'), owner_id:g('owner_id'), accredited:g('accredited') == null ? null : g('accredited') === 'true', notes:g('notes') };
    if (o.code && !/^[A-Z0-9-]{2,20}$/.test(o.code)) return toast('Kod yalnız harf, rakam ve tire içerebilir (2–20 karakter)', true);
    const r = id ? await sb.from('q_devices').update(o).eq('id', id).select('id') : await sb.from('q_devices').insert(o).select('id');
    if (r.error) return toast(/q_devices_code_key/.test(r.error.message) ? 'Bu kod başka bir cihazda kullanılıyor' : dbErr(r.error), true);
    toast('Kaydedildi'); if (id) viewDevice(id); else location.hash = '#/kalibrasyon/' + r.data[0].id; }); };
  q('#dcan') && (q('#dcan').onclick = e => qCancel(e.currentTarget, 'q_devices', id, () => viewDevice(id)));
  q('#ddel') && (q('#ddel').onclick = async () => { if (!confirmTwice(q('#ddel'), 'Emin misin? Tekrar bas')) return;
    const { error } = await sb.from('q_devices').delete().eq('id', id); if (error) return toast(dbErr(error), true); toast('Silindi'); location.hash = '#/kalibrasyon'; });
}

// ---------------------------------------------------------------- ŞARTLI KABULLER (alım giriş kontrolü)
// Giriş kontrolünde "şartlı kabul" verilip stoğa alınan malzemeler ve kayıtlı sorun / sapma; kayıt purchase_inspections'tadır.
async function viewCondAccept(){
  shell('kalite/sartli', '<h1>Şartlı kabuller</h1><p class="sub">Yükleniyor…</p>');
  await loadStock();
  const { data, error } = await sb.from('purchase_inspections').select('*').eq('result', 'sartli').is('voided_at', null).order('inspected_at', { ascending:false });
  const R = data || [];
  shell('kalite/sartli', `<div class="pagehead"><div><h1>Şartlı kabuller</h1><p class="lede">Giriş kontrolünde şartlı kabul edilip stoğa alınan malzemeler, kayıtlı sorun / sapma ile. Satıra tıklayınca alım açılır.</p></div></div>
    ${error ? `<div class="empty">${esc(dbErr(error))}</div>` : `<div class="tablewrap">${R.length ? `<table><thead><tr><th class="nosort">Tarih</th><th class="nosort">Malzeme</th><th class="nosort">Tedarikçi</th><th class="nosort num">Adet</th><th class="nosort">Sorun / sapma</th><th class="nosort">Kontrol eden</th><th class="nosort"></th></tr></thead><tbody>
      ${R.map(r => `<tr data-pid="${r.purchase_id}"><td style="white-space:nowrap">${fmtD((r.inspected_at || '').slice(0, 10))}</td><td>${esc(r.item_name || '')}</td><td>${esc(supName(r.supplier_id) || '')}</td><td class="num">${r.qty == null ? '—' : fmtQ(r.qty)}</td><td class="amber-txt" style="white-space:pre-wrap">${esc(r.deviation_note || '')}</td><td class="sub">${esc(r.inspected_by_name || '')}</td><td>${ncrBtn('purchase', r.purchase_id)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Şartlı kabul kaydı yok.</div>'}</div>`}`);
  qa('tr[data-pid]').forEach(t => t.onclick = e => { if (!e.target.closest('a')) location.hash = '#/alimlar/' + t.dataset.pid; });
}

// ---------------------------------------------------------------- SÜREÇ HEDEFLERİ (ACR-LS-KY-02)
// Tanım q_kpis, dönem değerleri q_kpi_values; tuttu / tutmadı ve sonraki ölçüm tarihi veritabanı tetikleyicisinde hesaplanır.
// Değeri yalnız sorumlusu girer (Kalite + Yönetici de girebilir); tanım ekleme, düzenleme ve silme Kalite + Yönetici.
const KPI_DEPS = ['Kalite', 'Üretim', 'Satış', 'Support', 'Tedarik', 'Proje', 'Yazılım', 'Elektronik', 'Mekanik', 'İK', 'Yönetim'];
const KPI_OPS = { '>=':'En az (≥)', '<=':'En çok (≤)', '=':'Eşit (=)', manual:'Elle (tuttu / tutmadı)' };
// otomatik ölçüt: değer veritabanında kpi_auto ile hesaplanır, forma önerilir; kaydedilen değer o dönem için donar
const KPI_AUTO = { zamaninda_sevk:['Zamanında sevk oranı (sevk ≤ planlanan, iç siparişler hariç)', '%'], rma_kapanis:['Ortalama RMA kapanış süresi (talep → teslim)', 'gün'], support_ilk_cevap:['Support ilk cevap süresi (açılış → ilk giden mesaj)', 'saat'],
  giris_red:['Giriş kontrol red oranı', '%'], tedarikci_zamaninda:['Tedarikçi zamanında teslim (teslim ≤ termin)', '%'] };
const kpFrom = (k, pe) => { const d = new Date(addDays(pe, 1) + 'T12:00:00Z'), day = d.getUTCDate(); d.setUTCMonth(d.getUTCMonth() - ({ 'Aylık':1, 'Yıllık':12 }[k.freq] || 3)); if (d.getUTCDate() !== day) d.setUTCDate(0); return d.toISOString().slice(0, 10); };
const canKpi = () => can('viewer', 'sales', 'production', 'orders', 'support', 'purchasing', 'stock', 'muhasebe', 'kalite', 'admin');
let KP = null, kpSel = null, kpMode = '', kpF = { s:'', dep:'', proc:'', own:'', prj:'', st:'' };
const kpOwn = id => (KP.ppl.find(p => p.id === id) || {}).name || '';
const kpLast = k => (KP.V[k.id] || [])[0] || null;        // değerler dönem sonuna göre azalan sıralı
const kpLate = k => !!(k.active && k.next_due && k.next_due < today());
const kpSt = v => !v ? 'none' : v.met === true ? 'met' : v.met === false ? 'miss' : 'none';
const kpShow = (k, v) => !v ? '' : v.value_num != null ? kFmt(+v.value_num) + (k.unit === '%' ? ' %' : k.unit ? ' ' + k.unit : '') : v.met === true ? 'Tuttu' : v.met === false ? 'Tutmadı' : (v.value_text || '');
const kpPj = k => k.project_id ? KP.P.find(p => p.id === k.project_id) || null : null;
async function kpLoad(){
  const [a, b, c, ppl] = await Promise.all([sb.from('q_kpis').select('*').order('code'), sb.from('q_kpi_values').select('*').order('period_end', { ascending:false }),
    sb.from('kys_projects').select('id,code,tag,name').order('code'), people().catch(() => [])]);
  const V = {}; (b.data || []).forEach(v => (V[v.kpi_id] = V[v.kpi_id] || []).push(v));
  return (KP = { R:a.data || [], V, P:c.data || [], ppl, err:a.error || b.error });
}
const kpFilt = () => { const f = kpF, s = f.s.toLocaleLowerCase('tr');
  return KP.R.filter(k => (!f.dep || k.department === f.dep) && (!f.proc || k.process === f.proc) && (!f.own || k.owner_id === f.own)
    && (!f.prj || (f.prj === '0' ? !k.project_id : String(k.project_id) === f.prj)) && (!f.st || (f.st === 'late' ? kpLate(k) : kpSt(kpLast(k)) === f.st))
    && (!s || [k.code, k.process, k.department, k.indicator, k.target_text, kpOwn(k.owner_id)].join(' ').toLocaleLowerCase('tr').includes(s))); };
const kpRows = R => R.map(k => { const v = kpLast(k), pj = kpPj(k);
  return `<tr data-k="${k.id}" class="${kpSel === k.id ? 'kp-on' : ''}"><td class="mono">${esc(k.code)}</td><td>${esc(k.process)}</td><td>${esc(k.department || '')}</td><td><b style="font-weight:600">${esc(k.indicator)}</b>${pj ? `<div class="sub">${esc(kPName(pj))}</div>` : ''}</td><td>${esc(k.target_text)}</td><td>${esc(k.freq)}</td>
    <td style="white-space:nowrap">${!k.active ? '<span class="sub">Pasif</span>' : fmtD(k.next_due) + (kpLate(k) ? ' <b class="late-txt">gecikti</b>' : '')}</td><td>${esc(kpOwn(k.owner_id))}</td>
    <td class="kp-${kpSt(v)}" style="white-space:nowrap">${v ? `${fmtD(v.period_end)}<div><b>${esc(kpShow(k, v))}</b></div>` : '<span class="sub">Ölçülmedi</span>'}</td></tr>`; }).join('');
const kpTable = R => R.length ? `<div class="tablewrap"><table class="kptab"><thead><tr>${['KPI No', 'Süreç', 'Departman', 'Gösterge', 'Hedef', 'Ölçüm sıklığı', 'Bir sonraki ölçüm tarihi', 'Sorumlu', 'Son dönem tarihi ve değeri'].map(h => `<th class="nosort">${h}</th>`).join('')}</tr></thead><tbody>${kpRows(R)}</tbody></table></div>`
  : '<div class="empty">Süzgece uyan hedef yok.</div>';
function kpVForm(k){
  const T = today(), pe = k.next_due && k.next_due < T ? k.next_due : T;
  return `<form id="kpvf" class="fs" novalidate><h3>Değer gir</h3><fieldset class="plainfs"><div class="row r4"><label class="f">Dönem sonu<input type="date" name="pe" value="${pe}" max="${T}"></label>
    ${k.op === 'manual' ? `<label class="f">Sonuç<select name="met"><option value="">Seçin…</option><option value="true">Tuttu</option><option value="false">Tutmadı</option></select></label><label class="f">Açıklama <span class="hint">isteğe bağlı</span><input name="vt"></label>`
      : `<label class="f">Değer${k.unit ? ` (${esc(k.unit)})` : ''}<input type="text" inputmode="decimal" name="vn"></label>`}
    <label class="f">Not <span class="hint">isteğe bağlı</span><input name="note"></label></div>${k.auto_metric && k.op !== 'manual' ? '<p class="note" id="kpauto">Otomatik değer hesaplanıyor…</p>' : ''}<p><button class="btn primary">Kaydet</button> <span class="sub">Aynı dönem sonu varsa değer güncellenir.</span></p></fieldset></form>`;
}
function kpDetail(k){
  const V = KP.V[k.id] || [], ed = canQ(), pj = kpPj(k), f = (l, h) => `<div><div class="sub">${l}</div>${h || '—'}</div>`;
  return `<div class="panel kp-det"><div class="pagehead" style="margin-bottom:10px"><div><h2 style="margin:0">${esc(k.code)} · ${esc(k.indicator)}</h2></div><div>${ed ? '<button class="btn" id="kpedit">Düzenle</button> ' : ''}${can('admin') ? '<button class="btn danger" id="kpdel">Sil</button> ' : ''}<button class="btn" id="kpclose">Kapat</button></div></div>
  <div class="kp-info">${f('Süreç', esc(k.process))}${f('Departman', esc(k.department || ''))}${f('Proje', pj ? esc(kPName(pj)) : 'Kurumsal')}${f('Sorumlu', esc(kpOwn(k.owner_id)))}${f('Hedef', esc(k.target_text))}${f('Ölçüm sıklığı', esc(k.freq))}${f('Sonraki ölçüm', k.active ? fmtD(k.next_due) : 'Pasif')}${f('İlk ölçüm tarihi', fmtD(k.start_date))}${k.auto_metric ? f('Otomatik ölçüt', esc(KPI_AUTO[k.auto_metric][0])) : ''}</div>
  <p><span class="sub">Formül</span><br>${esc(k.formula || '—')}</p><p><span class="sub">Kaynak / yöntem</span><br>${esc(k.source)}</p>
  <h3>Değer geçmişi</h3>${V.length ? `<div class="tablewrap"><table><thead><tr><th class="nosort">Dönem sonu</th><th class="nosort">Değer</th><th class="nosort">Not</th><th class="nosort">Giren</th>${ed ? '<th class="nosort"></th>' : ''}</tr></thead><tbody>${V.map(v => `<tr style="cursor:default"><td style="white-space:nowrap">${fmtD(v.period_end)}</td><td class="kp-${kpSt(v)}"><b>${esc(kpShow(k, v))}</b>${v.value_text && v.value_num != null ? `<div class="sub">${esc(v.value_text)}</div>` : ''}${v.value_num == null && v.value_text && v.met != null ? `<div class="sub">${esc(v.value_text)}</div>` : ''}</td><td>${esc(v.note || '')}</td><td class="sub">${esc(v.entered_by_name || '')}${v.entered_at ? ', ' + fmtDT(v.entered_at) : ''}</td>${ed ? `<td>${can('admin') ? `<button class="btn sm danger" data-vdel="${v.id}">Sil</button>` : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="sub">Henüz değer girilmedi.</p>'}
  ${ed || k.owner_id === S.profile.id ? kpVForm(k) : ''}</div>`;
}
function kpForm(k){
  const d = k || { freq:'Çeyreklik', op:'>=', active:true }, v = x => esc(d[x] ?? ''), deps = [...new Set([...KPI_DEPS, ...KP.R.map(r => r.department).filter(Boolean)])];
  const sel = (n, rows, cur, blank) => `<select name="${n}">${blank ? `<option value="">${blank}</option>` : ''}${rows.map(([val, l]) => `<option value="${esc(val)}" ${String(cur ?? '') === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<div class="panel kp-det"><h2 style="margin:0 0 10px">${k ? 'Hedefi düzenle' : 'Yeni hedef'}</h2><form id="kpf" class="fs" novalidate><fieldset class="plainfs">
    <div class="row r4"><label class="f">KPI No<input name="code" value="${v('code')}" placeholder="KPI-XXX-01"></label><label class="f">Süreç<input name="process" value="${v('process')}"></label>
      <label class="f">Departman<input name="department" list="kpdeps" value="${v('department')}"><datalist id="kpdeps">${deps.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label><label class="f">Proje${sel('project_id', KP.P.map(p => [p.id, kPName(p)]), d.project_id, 'Kurumsal')}</label></div>
    <div class="row r2"><label class="f">Gösterge<input name="indicator" value="${v('indicator')}"></label><label class="f">Formül<input name="formula" value="${v('formula')}"></label></div>
    <div class="row r4"><label class="f">Sorumlu${sel('owner_id', KP.ppl.map(p => [p.id, p.name]), d.owner_id, '—')}</label><label class="f">Ölçüm sıklığı${sel('freq', ['Aylık', 'Çeyreklik', 'Yıllık'].map(x => [x, x]), d.freq)}</label>
      <label class="f">Karşılaştırma${sel('op', Object.entries(KPI_OPS), d.op)}</label><label class="f">Hedef değer<input name="target_num" inputmode="decimal" value="${v('target_num')}"></label></div>
    <div class="row r4"><label class="f">Hedef metni <span class="hint">boşsa değerden yazılır</span><input name="target_text" value="${v('target_text')}"></label><label class="f">Birim<input name="unit" value="${v('unit')}" placeholder="%, gün, adet"></label>
      <label class="f">İlk ölçüm tarihi<input type="date" name="start_date" value="${v('start_date')}"></label><label class="f">Durum${sel('active', [['true', 'Aktif'], ['false', 'Pasif (hatırlatma yok)']], String(d.active))}</label></div>
    <label class="f">Otomatik ölçüt <span class="hint">seçilirse değer girerken sistem hesaplar ve önerir</span>${sel('auto_metric', Object.entries(KPI_AUTO).map(([x, [l, u]]) => [x, `${l} · ${u}`]), d.auto_metric, 'Yok (elle)')}</label>
    <label class="f">Kaynak / yöntem <span class="hint">değer nereden alınır, nasıl hesaplanır</span><textarea name="source" rows="2">${v('source')}</textarea></label>
    <p><button class="btn primary">Kaydet</button> <button type="button" class="btn" id="kpcancel">Vazgeç</button></p></fieldset></form></div>`;
}
const kpCur = () => KP.R.find(x => x.id === kpSel) || null;
const kpPanel = () => kpMode === 'new' ? kpForm(null) : kpSel && kpCur() ? (kpMode === 'edit' ? kpForm(kpCur()) : kpDetail(kpCur())) : '';
async function viewKpis(){
  await kpLoad(); const ed = canQ(), R0 = KP.R, uniq = x => [...new Set(R0.map(x).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  if (kpSel && !kpCur()) { kpSel = null; kpMode = ''; }
  const opt = (rows, cur) => rows.map(([v, l]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('');
  shell('kalite/hedefler', `<div class="pagehead"><div><h1>Süreç hedefleri</h1><p class="lede">ACR-LS-KY-02 · Süreçlerin hedefleri ve performans göstergeleri. Değeri sorumlusu girer; hedefi Kalite ve Yönetici belirler.</p></div>${ed ? '<button class="btn primary" id="kpnew">Yeni hedef</button>' : ''}</div>
  ${KP.err ? `<div class="empty">${esc(dbErr(KP.err))}</div>` : `<div class="toolbar noprint"><input type="search" id="kps" placeholder="Ara…" value="${esc(kpF.s)}">
    <select id="kpproc"><option value="">Tüm süreçler</option>${opt(uniq(k => k.process).map(x => [x, x]), kpF.proc)}</select><select id="kpdep"><option value="">Tüm departmanlar</option>${opt(uniq(k => k.department).map(x => [x, x]), kpF.dep)}</select>
    <select id="kpown"><option value="">Tüm sorumlular</option>${opt([...new Set(R0.map(k => k.owner_id).filter(Boolean))].map(i => [i, kpOwn(i)]).sort((a, b) => a[1].localeCompare(b[1], 'tr')), kpF.own)}</select>
    <select id="kpprj"><option value="">Kurumsal + projeler</option><option value="0" ${kpF.prj === '0' ? 'selected' : ''}>Yalnız kurumsal</option>${opt(KP.P.map(p => [p.id, kPName(p)]), kpF.prj)}</select>
    <select id="kpst">${opt([['', 'Tüm durumlar'], ['met', 'Tuttu'], ['miss', 'Tutmadı'], ['none', 'Ölçülmedi'], ['late', 'Gecikmiş']], kpF.st)}</select><span style="flex:1"></span><span class="sub" id="kpn"></span><button class="btn" id="kpcsv">CSV indir</button></div>
  <div id="kppanel">${kpPanel()}</div><div id="kptb"></div>`}`);
  if (KP.err) return;
  const draw = () => { const R = kpFilt(); q('#kptb').innerHTML = kpTable(R); q('#kpn').textContent = `${R.length} / ${R0.length} hedef`; qa('tr[data-k]').forEach(t => t.onclick = () => { kpSel = +t.dataset.k; kpMode = ''; viewKpis().then(() => q('#kppanel').scrollIntoView({ block:'nearest' })); }); };
  draw();
  [['kpproc', 'proc'], ['kpdep', 'dep'], ['kpown', 'own'], ['kpprj', 'prj'], ['kpst', 'st']].forEach(([id, k]) => q('#' + id).onchange = e => { kpF[k] = e.target.value; draw(); });
  q('#kps').oninput = e => { kpF.s = e.target.value.trim(); draw(); };
  q('#kpcsv').onclick = () => { const rows = [['KPI No', 'Süreç', 'Departman', 'Gösterge', 'Formül', 'Hedef', 'Ölçüm sıklığı', 'Bir sonraki ölçüm tarihi', 'Sorumlu', 'Proje', 'Son dönem tarihi', 'Son değer', 'Durum'],
      ...kpFilt().map(k => { const v = kpLast(k), pj = kpPj(k); return [k.code, k.process, k.department || '', k.indicator, k.formula || '', k.target_text, k.freq, k.active ? k.next_due || '' : 'Pasif', kpOwn(k.owner_id), pj ? kPName(pj) : 'Kurumsal', v ? v.period_end : '', kpShow(k, v), { met:'Tuttu', miss:'Tutmadı', none:'Ölçülmedi' }[kpSt(v)]]; })];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(c => `"${csvSafe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n')], { type:'text/csv;charset=utf-8' })); a.download = `surec-hedefleri-${today()}.csv`; a.click(); };
  q('#kpnew') && (q('#kpnew').onclick = () => { kpSel = null; kpMode = 'new'; viewKpis(); });
  q('#kpclose') && (q('#kpclose').onclick = () => { kpSel = null; kpMode = ''; viewKpis(); });
  q('#kpcancel') && (q('#kpcancel').onclick = () => { kpMode = ''; viewKpis(); });
  q('#kpedit') && (q('#kpedit').onclick = () => { kpMode = 'edit'; viewKpis(); });
  q('#kpdel') && (q('#kpdel').onclick = async () => { const k = kpCur(); if (!confirmTwice(q('#kpdel'), 'Değerleriyle silinir. Tekrar bas')) return;
    const { error } = await sb.from('q_kpis').delete().eq('id', k.id); if (error) return toast(dbErr(error), true); toast('Silindi'); kpSel = null; viewKpis(); });
  qa('[data-vdel]').forEach(b => b.onclick = async () => { if (!confirmTwice(b, 'Emin misin? Tekrar bas')) return;
    const { error } = await sb.from('q_kpi_values').delete().eq('id', +b.dataset.vdel); if (error) return toast(dbErr(error), true); toast('Silindi'); viewKpis(); });
  if (q('#kpauto')) { const k = kpCur(), f = q('#kpvf').elements, box = q('#kpauto');
    const calc = async () => { const pe = f.pe.value; if (!pe) return; const fr = kpFrom(k, pe); box.textContent = 'Otomatik değer hesaplanıyor…';
      const { data, error } = await sb.rpc('kpi_auto', { p_metric:k.auto_metric, p_from:fr, p_to:pe, p_since:k.start_date || null }); if (!box.isConnected || f.pe.value !== pe) return;
      const r = (data || [])[0]; if (error) return box.textContent = 'Otomatik değer alınamadı: ' + dbErr(error);
      if (!r || r.value == null) return box.textContent = `Otomatik: ${fmtD(fr)} – ${fmtD(pe)} döneminde veri yok.`;
      box.innerHTML = `Otomatik: <b>${esc(kFmt(+r.value))}${k.unit ? ' ' + esc(k.unit) : ''}</b> <span class="sub">(${fmtD(fr)} – ${fmtD(pe)}, ${r.n} kayıt)</span> <button type="button" class="btn sm" id="kpaput">Değere yaz</button>`;
      q('#kpaput').onclick = () => { f.vn.value = String(r.value).replace('.', ','); if (!f.note.value) f.note.value = `Otomatik (${r.n} kayıt)`; }; };
    f.pe.onchange = calc; calc(); }
  q('#kpvf') && (q('#kpvf').onsubmit = e => { e.preventDefault(); return busy(e, async () => { const k = kpCur(), f = e.target.elements, pe = f.pe.value;
    if (!pe) return toast('Dönem sonu tarihini girin', true); if (pe > today()) return toast('Dönem sonu bugünden ileri olamaz', true);
    const o = { kpi_id:k.id, period_end:pe, note:f.note.value.trim() || null };
    if (k.op === 'manual') { if (!f.met.value) return toast('Tuttu mu, tutmadı mı seçin', true); o.met = f.met.value === 'true'; o.value_text = f.vt.value.trim() || null; }
    else { const n = num0(f.vn.value.trim()); if (n == null || isNaN(n)) return toast('Sayısal değer girin', true); o.value_num = n; }
    const { error } = await sb.from('q_kpi_values').upsert(o, { onConflict:'kpi_id,period_end' }); if (error) return toast(dbErr(error), true);
    toast('Kaydedildi'); viewKpis(); }); });
  q('#kpf') && (q('#kpf').onsubmit = e => { e.preventDefault(); return busy(e, async () => { const f = e.target.elements, g = x => f[x].value.trim() || null, k = kpMode === 'edit' ? kpCur() : null;
    const op = f.op.value, tn = op === 'manual' ? null : num0(g('target_num')), code = (g('code') || '').toUpperCase(), unit = g('unit');
    if (!/^[A-Z0-9-]{2,20}$/.test(code)) return toast('KPI No yalnız harf, rakam ve tire içerebilir (2–20 karakter)', true);
    if (!g('process') || !g('indicator') || !g('source') || !g('start_date')) return toast('Süreç, gösterge, kaynak / yöntem ve ilk ölçüm tarihi zorunlu', true);
    if (op !== 'manual' && (tn == null || isNaN(tn))) return toast('Hedef değerini sayı olarak girin', true);
    const tt = g('target_text') || (op === 'manual' ? null : ({ '>=':'≥ ', '<=':'≤ ', '=':'' }[op]) + (unit === '%' ? '%' + kFmt(tn) : kFmt(tn) + (unit ? ' ' + unit : '')));
    if (!tt) return toast('Elle değerlendirilen hedef için hedef metni yazın', true);
    const o = { code, process:g('process'), department:g('department'), indicator:g('indicator'), formula:g('formula'), owner_id:g('owner_id'), freq:f.freq.value, op, target_num:tn, target_text:tt, unit, source:g('source'),
      project_id:g('project_id') ? +g('project_id') : null, start_date:g('start_date'), active:f.active.value === 'true', auto_metric:f.auto_metric.value || null };
    const r = k ? await sb.from('q_kpis').update(o).eq('id', k.id).select('id') : await sb.from('q_kpis').insert(o).select('id');
    if (r.error) return toast(/q_kpis_code_key/.test(r.error.message) ? 'Bu KPI No başka bir hedefte kullanılıyor' : dbErr(r.error), true);
    toast('Kaydedildi'); kpSel = r.data[0] ? r.data[0].id : null; kpMode = ''; viewKpis(); }); });
}

// ==== Denetim paketi (#/kalite/denetim) ====
// Tetkikçiye o anki hâliyle tek sayfalık özet; sayılar ilgili ekranların kullandığı aynı sorgulardan gelir. Tarayıcıdan PDF.
// K-7: proje süzgeci; belgelerde şirket geneli + projenin belgeleri, uygunsuzluk / hedef / risk yalnız seçilen proje, kalibrasyon şirket geneli
let apPrj = '';
async function viewAuditPack(){
  shell('kalite', '<div class="empty">Yükleniyor…</div>');
  const get = p => p.then(r => r.data || [], () => []);
  const [K, , N0, D, RK0, RK2, ID] = await Promise.all([kysLoad(), kpLoad(), get(sb.from('ncr').select('id,no,title,status,opened_at,product,project_id').order('opened_at', { ascending:false })),
    get(sb.from('q_devices').select('id,code,name,status,cal_required,last_cal_date,next_cal_date,cal_provider').order('code')),
    get(sb.from('kys_records').select('id,data').eq('code', 'ACR-LS-RK-01').eq('kind', 'row')),
    get(sb.from('kys_records').select('id,data,project_id').eq('code', 'ACR-LS-RK-02').eq('kind', 'row').order('id')),
    get(sb.from('kys_records').select('id,code,record_no,data,project_id').eq('kind', 'doc').not('project_id', 'is', null))]);
  const AP = apPrj && apPrj !== '0' && K ? kPj(K, apPrj) : null; if (apPrj && apPrj !== '0' && !AP) apPrj = '';
  const N = N0.filter(n => !apPrj || (AP ? n.project_id === AP.id : !n.project_id));
  const kpR = KP.R.filter(k => !apPrj || (AP ? k.project_id === AP.id : !k.project_id));
  // proje riskleri ACR-LS-RK-02 satırlarında: Durum 12. sütun, Seviye 8.
  const RK = AP ? [] : RK0, RKp = AP ? RK2.filter(r => r.project_id === AP.id).map(r => { const w = r.data.row || []; return { w:[w[0], w[1], w[2]], lv:w[7] || '', st:w[12] || 'Açık' }; }) : [];
  const T = today(), tbl = (h, rows) => rows.length ? `<div class="tablewrap"><table><thead><tr>${h.map(x => `<th class="nosort">${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr style="cursor:default">${r.map(c => `<td>${c ?? ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="sub">Kayıt yok.</p>';
  const cnt = (L, f) => Object.entries(L.reduce((m, x) => (m[f(x)] = (m[f(x)] || 0) + 1, m), {})).map(([k, n]) => `${esc(k)}: <b>${n}</b>`).join(' · ');
  const docs = K ? K.ITEMS.filter(i => (i.kind === 'doc' || i.kind === 'form') && (!apPrj || !i.pk || (AP && i.pk === AP.code))) : [];
  const dRows = docs.map(i => [`<span class="mono">${esc(i.no || i.code)}</span>`, esc(i.title), esc(i.rev || '00'), esc(kDate(K, i)), esc(i.owner || '')]);
  if (AP) ID.filter(r => r.project_id === AP.id && (r.data || {}).state === 'yururlukte' && K.PT.docs[r.code]).forEach(r => dRows.push([`<a class="mono" href="${kHref(r.code, AP)}">${esc(r.record_no || r.code + '-' + AP.code)}</a>`, esc(K.PT.docs[r.code].title), esc(r.data.rev || '00'), esc(r.data.date || ''), esc((K.BY[r.code] || {}).owner || '')]));
  const nOpen = N.filter(n => !['kapali', 'iptal'].includes(n.status));
  const dLate = D.filter(d => d.cal_required && d.status === 'kullanimda' && d.next_cal_date && d.next_cal_date < T);
  const risks = [...RK.map(rkG), ...RKp].filter(r => RK_OPEN.includes(r.st));
  shell('kalite', `<div class="kys"><div class="noprint">${K ? kysNav(K, 'denetim') : ''}</div>
    <div class="pagehead"><div><h1>Denetim paketi${AP ? ' · ' + esc(kPName(AP)) : apPrj === '0' ? ' · Şirket geneli' : ''}</h1><p class="lede">Hazırlanma: ${fmtDT(new Date().toISOString())} · ${esc(S.profile.full_name || '')}. İçerik bu anın verisidir.${AP ? ' Dokümanlarda şirket geneli belgeler ve projenin belgeleri; uygunsuzluk, süreç hedefi ve risklerde yalnız bu proje; kalibrasyon şirket geneli.' : ''}</p></div>
      <div class="noprint" style="display:flex;gap:8px;align-items:center"><select id="apprj" aria-label="Proje"><option value="">Proje: tümü</option><option value="0">Şirket geneli</option>${K ? K.P.map(p => `<option value="${p.id}">${esc(p.code)} · ${esc(kPName(p))}</option>`).join('') : ''}</select><button class="btn" id="aprint">Yazdır / PDF</button></div></div>
    <section class="panel"><h2>Özet</h2><dl class="kv"><dt>Yürürlükteki doküman / form</dt><dd>${dRows.length}</dd><dt>Açık uygunsuzluk / DF</dt><dd>${nOpen.length} / ${N.length}</dd><dt>Kalibrasyonu geçmiş cihaz</dt><dd>${dLate.length} / ${D.length}</dd>
      <dt>Açık risk / fırsat</dt><dd>${risks.length}</dd><dt>Süreç hedefi (tuttu / ölçülen)</dt><dd>${kpR.filter(k => kpSt(kpLast(k)) === 'met').length} / ${kpR.filter(k => kpLast(k)).length} · toplam ${kpR.length}</dd></dl></section>
    <section class="panel mt"><h2>Yürürlükteki dokümanlar <span class="sub">${dRows.length}</span></h2>${tbl(['No', 'Başlık', 'Rev', 'Tarih', 'Sorumlu'], dRows)}</section>
    <section class="panel mt"><h2>Uygunsuzluk / DF <span class="sub">${cnt(N, n => NCR_ST[n.status] || n.status)}</span></h2>${tbl(['No', 'Başlık', 'Ürün', 'Açılış', 'Durum'], nOpen.map(n => [`<a href="#/uygunsuzluk/${n.id}">${esc(n.no || '#' + n.id)}</a>`, esc(n.title || ''), esc(n.product || ''), fmtD((n.opened_at || '').slice(0, 10)), esc(NCR_ST[n.status] || n.status)]))}</section>
    <section class="panel mt"><h2>Kalibrasyon listesi <span class="sub">${D.length}</span></h2>${tbl(['Kod', 'Cihaz', 'Durum', 'Son', 'Sonraki', 'Sağlayıcı'], D.map(d => [esc(d.code || ''), esc(d.name || ''), esc(DEV_ST[d.status] || d.status || ''), fmtD(d.last_cal_date), d.cal_required ? `<span class="${dLate.includes(d) ? 'late-txt' : ''}">${fmtD(d.next_cal_date)}</span>` : 'Gerekmiyor', esc(d.cal_provider || '')]))}</section>
    <section class="panel mt"><h2>Süreç hedefleri <span class="sub">${kpR.length}</span></h2>${tbl(['KPI', 'Gösterge', 'Hedef', 'Son dönem', 'Değer', 'Durum'], kpR.map(k => { const v = kpLast(k); return [esc(k.code), esc(k.indicator), esc(k.target_text || ''), v ? fmtD(v.period_end) : '—', esc(kpShow(k, v)), { met:'Tuttu', miss:'Tutmadı', none:'Ölçülmedi' }[kpSt(v)]]; }))}</section>
    <section class="panel mt"><h2>Risk kaydı · açık <span class="sub">${risks.length}</span></h2>${tbl(['No', 'Tür', 'Tanım', 'Seviye', 'Durum'], risks.map(r => [esc(r.w[0] || ''), esc(r.w[1] || ''), esc(r.w[2] || ''), esc(r.lv), esc(r.st)]))}</section></div>`);
  q('#aprint').onclick = () => window.print();
  q('#apprj').value = apPrj; q('#apprj').onchange = e => { apPrj = e.target.value; viewAuditPack(); };
}

// ---------------------------------------------------------------- STAJYERLER
// interns: yalnız Muhasebe + Yönetici (veritabanı kuralı). Stajyer #/staj-formu?k=<anahtar> sayfasından intern_submit ile gönderir;
// aynı TC ile tekrar gönderirse yalnız boş alanlar ve eksik belge linkleri dolar. Belge tamam = Muhasebe "kontrol edildi" işaretledi.
const INT_DOCS = { kimlik:'Nüfus cüzdanı fotokopisi', ogrenci:'Öğrenci belgesi (mezunsa diploma)', staj:'Okul staj formu / sözleşme', sgk:'SGK / müstehaklık belgesi' };
const INT_REQ = { tc_no:'TC kimlik no', sgk_no:'SGK sicil no', phone:'Telefon', email:'E-posta', school:'Okul', birth_date:'Doğum tarihi', start_date:'İşe giriş', end_date:'Staj bitiş tarihi', address:'İkamet adresi' };
// Excel'den gelen eski kayıtlarda belgeler tamam sayılır (kullanıcı kararı); yalnız staj bitiş tarihi aranır
const intMissing = r => r.source === 'excel' ? { f:r.end_date ? [] : ['end_date'], d:[] }
  : { f:Object.keys(INT_REQ).filter(k => !r[k]), d:Object.keys(INT_DOCS).filter(k => !(r.docs || {})[k] || !(r.docs[k].ok)) };
const intIsMiss = r => { const m = intMissing(r); return m.f.length + m.d.length > 0; };
async function loadInterns(){ if (!can('muhasebe', 'admin')) return; const { data } = await sb.from('interns').select('id,tc_no,sgk_no,phone,email,school,birth_date,start_date,address,docs,end_date,source');
  S.intMiss = (data || []).filter(r => (!r.end_date || r.end_date >= addDays(today(), -30)) && intIsMiss(r)).length; }   // bitişinden 30 gün geçmiş eski kayıtlar sayaca girmez
const intSt = r => { const T = today(); return r.start_date && r.start_date > T ? ['Başlayacak', 'p-amber'] : r.end_date && r.end_date < T ? ['Bitti', ''] : r.start_date ? ['Devam ediyor', 'p-green'] : ['Tarih yok', '']; };
let intF = { q:'', st:'', miss:false };
async function viewInterns(){
  if (!can('muhasebe', 'admin')) return shell('stajyerler', '<div class="empty">Bu sayfa yalnız Muhasebe ve Yönetici içindir.</div>');
  const [a, kq] = await Promise.all([sb.from('interns').select('*').order('start_date', { ascending:false, nullsFirst:false }), sb.from('intern_form_keys').select('*').order('id')]);
  let R = a.data || [], sel = null;
  const K = kq.data || [], link = k => location.origin + location.pathname + '#/staj-formu?k=' + k;
  const vis = () => { const s = intF.q.toLocaleLowerCase('tr'); return R.filter(r => (!intF.st || intSt(r)[0] === intF.st) && (!intF.miss || intIsMiss(r))
    && (!s || [r.full_name, r.school, r.department, r.tc_no, r.email].join(' ').toLocaleLowerCase('tr').includes(s))); };
  const missTxt = r => { const m = intMissing(r); if (!m.f.length && !m.d.length) return '<span class="pill p-green">Tamam</span>';
    const wait = m.d.filter(k => r.docs[k] && r.docs[k].url);   // link var, kontrol bekliyor
    return [...m.d.filter(k => !wait.includes(k)).map(k => `<span class="pill sp-high" title="Belge yok">${esc(INT_DOCS[k].split(' (')[0])}</span>`),
      ...wait.map(k => `<span class="pill p-amber" title="Link var, kontrol edilmedi">${esc(INT_DOCS[k].split(' (')[0])} · kontrol</span>`),
      m.f.length ? `<span class="sub">Eksik bilgi: ${m.f.map(k => INT_REQ[k]).join(', ')}</span>` : ''].join(' '); };
  const drawT = () => { const V = vis(); q('#intn').textContent = `${V.length} / ${R.length}`;
    q('#intt').innerHTML = V.length ? `<div class="tablewrap"><table><thead><tr>${['Ad soyad', 'Okul / bölüm', 'Giriş – çıkış', 'Durum', 'Eksikler'].map(h => `<th class="nosort">${h}</th>`).join('')}</tr></thead><tbody>${V.map(r => { const st = intSt(r);
      return `<tr data-i="${r.id}" class="${sel === r.id ? 'kp-on' : ''}"><td><b style="font-weight:600">${esc(r.full_name)}</b>${r.source === 'form' ? ' <span class="sub">form</span>' : ''}</td><td>${esc(r.school || '')}<div class="sub">${esc([r.department, r.edu_status].filter(Boolean).join(' · '))}</div></td>
        <td class="nw">${fmtD(r.start_date)} – ${r.end_date ? fmtD(r.end_date) : '…'}</td><td class="nw"><span class="pill ${st[1]}">${st[0]}</span></td><td>${missTxt(r)}</td></tr>`; }).join('')}</tbody></table></div>`
      : `<div class="empty">${R.length ? 'Bu süzgeçle kayıt yok.' : 'Henüz stajyer kaydı yok.'}</div>`;
    qa('#intt tr[data-i]').forEach(t => t.onclick = () => { sel = +t.dataset.i; drawT(); drawP(); }); };
  const drawP = () => { const p = q('#intp'); if (sel == null) return (p.innerHTML = ''); const r = sel === 0 ? { docs:{} } : R.find(x => x.id === sel) || { docs:{} }, v = k => esc(r[k] ?? '');
    p.innerHTML = `<section class="panel mt"><h2>${sel === 0 ? 'Yeni stajyer' : esc(r.full_name)}</h2>${r.updated_by_name ? `<p class="sub" style="margin-top:0">Son değişiklik ${fmtDT(r.updated_at)} · ${esc(r.updated_by_name)}</p>` : ''}
      <form id="intf" class="kys" novalidate><div class="fgrid">
      <label class="w2">Ad soyad<input type="text" id="i_full_name" maxlength="120" value="${v('full_name')}"></label><label>TC kimlik no<input type="text" id="i_tc_no" maxlength="11" inputmode="numeric" value="${v('tc_no')}"></label>
      <label>E-posta<input type="email" id="i_email" maxlength="200" value="${v('email')}"></label><label>Telefon<input type="text" id="i_phone" maxlength="30" value="${v('phone')}"></label><label>Doğum tarihi<input type="date" id="i_birth_date" value="${v('birth_date')}"></label>
      <label>Okul<input type="text" id="i_school" maxlength="160" value="${v('school')}"></label><label>Bölüm<input type="text" id="i_department" maxlength="120" value="${v('department')}"></label><label>Eğitim durumu<input type="text" id="i_edu_status" maxlength="60" value="${v('edu_status')}"></label>
      <label>SGK sicil no<input type="text" id="i_sgk_no" maxlength="40" value="${v('sgk_no')}"></label><label>İşe giriş<input type="date" id="i_start_date" value="${v('start_date')}"></label><label>İşten çıkış<input type="date" id="i_end_date" value="${v('end_date')}"></label>
      <label class="w3">İkamet adresi<input type="text" id="i_address" maxlength="400" value="${v('address')}"></label>
      ${r.doc_link ? `<p class="w3 small" style="margin:0">Excel'deki belge klasörü: <a href="${esc(safeUrl(r.doc_link))}" target="_blank" rel="noopener">Drive'da aç ↗</a> (belge türleri ayrılmamış; aşağıda tek tek işaretleyin)</p>` : ''}
      ${Object.entries(INT_DOCS).map(([k, l]) => { const d = (r.docs || {})[k] || {};
        return `<label class="w2">${esc(l)} · Drive linki<input type="url" id="d_${k}" maxlength="500" value="${esc(d.url || '')}"></label><label class="chk" style="align-self:end;display:flex;flex-direction:row;align-items:center;gap:6px;padding-bottom:10px"><input type="checkbox" id="o_${k}" style="width:auto;margin:0" ${d.ok ? 'checked' : ''}> Kontrol edildi${d.url ? ` · <a href="${esc(safeUrl(d.url))}" target="_blank" rel="noopener">aç ↗</a>` : ''}</label>`; }).join('')}
      <label class="w3">Not<textarea id="i_note" rows="2" maxlength="2000">${v('note')}</textarea></label></div>
      <p><button class="btn primary">Kaydet</button> <button type="button" class="btn" data-a="c">Kapat</button>${sel ? ' <span style="flex:1"></span><button type="button" class="btn danger" data-a="del">Sil</button>' : ''}</p></form></section>`;
    p.scrollIntoView({ block:'nearest' });
    p.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'c') { sel = null; drawP(); drawT(); return; }
      if (!confirmTwice(b, 'Kalıcı silinsin mi?')) return; const x = await sb.from('interns').delete().eq('id', sel).select('id'); if (x.error || !x.data.length) return toast(x.error ? dbErr(x.error) : 'Silinemedi', true); toast('Silindi'); viewInterns(); };
    q('#intf').onsubmit = e => { e.preventDefault(); return busy(e, async () => { const g = id => (q('#' + id).value || '').trim();
      const o = {}; ['full_name', 'tc_no', 'email', 'phone', 'birth_date', 'school', 'department', 'edu_status', 'sgk_no', 'start_date', 'end_date', 'address', 'note'].forEach(k => o[k] = g('i_' + k) || null);
      if (!o.full_name || o.full_name.length < 3) return toast('Ad soyad girin', true);
      if (o.tc_no && !/^[1-9]\d{10}$/.test(o.tc_no)) return toast('TC kimlik no 11 haneli olmalı', true);
      if (o.start_date && o.end_date && o.end_date < o.start_date) return toast('Çıkış tarihi girişten önce olamaz', true);
      o.docs = {}; for (const k of Object.keys(INT_DOCS)) { const u = g('d_' + k), ok = q('#o_' + k).checked; if (u && !/^https:\/\//i.test(u)) return toast('Belge linki https:// ile başlamalı', true); if (u || ok) o.docs[k] = { ...(u ? { url:u } : {}), ...(ok ? { ok:true } : {}) }; }
      const x = sel ? await sb.from('interns').update(o).eq('id', sel).select('id') : await sb.from('interns').insert({ ...o, source:'elle' }).select('id');
      if (x.error || !x.data || !x.data.length) return toast(x.error ? (/interns_tc_uq/.test(x.error.message) ? 'Bu TC kimlik no ile kayıt var' : dbErr(x.error)) : 'Kaydedilemedi', true);
      toast('Kaydedildi'); sel = x.data[0].id; await loadInterns(); viewInterns(); }); }; };
  shell('stajyerler', `<div class="pagehead"><div><h1>Stajyerler</h1><p class="lede">Stajyer kayıtları ve belgeleri. Yalnız Muhasebe ve Yönetici görür. Stajyerler bilgilerini aşağıdaki form linkinden kendileri girer; aynı TC ile tekrar gönderen yalnız boş alanları ve eksik belgeleri tamamlar. Belge, linki açılıp "Kontrol edildi" işaretlenince tamam sayılır.</p></div>
    <button class="btn primary" id="intnew">Yeni stajyer</button></div>
    ${a.error ? `<div class="empty">${esc(dbErr(a.error))}</div>` : ''}
    <section class="panel"><h3 style="margin-top:0">Stajyer formu linkleri <span class="sub">${K.length} / 5</span></h3>
      ${K.map(x => `<div class="intk" data-k="${x.id}" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px"><b style="min-width:140px">${esc(x.label)}</b><input type="text" readonly value="${esc(link(x.k))}" style="flex:1;min-width:240px"><button type="button" class="btn sm" data-a="cp">Kopyala</button><button type="button" class="btn sm danger" data-a="rm">Sil</button><span class="sub">${fmtD((x.created_at || '').slice(0, 10))}${x.created_by_name ? ' · ' + esc(x.created_by_name) : ''}</span></div>`).join('') || '<p class="small">Henüz link yok.</p>'}
      ${K.length < 5 ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><input type="text" id="intlbl" maxlength="80" placeholder="Link adı (ör. 2027 yaz stajı)" style="flex:1;min-width:220px"><button class="btn" id="intkey">Yeni link üret</button></div>` : ''}
      <p class="small" style="margin:6px 0 0">Linki yalnız stajyerlere gönderin. Silinen link hemen geçersiz olur; o linkle gelmiş kayıtlar kalır. Belgeler "Stajyer Belgeleri" Drive klasöründe kişi klasörüne yüklenir.</p></section>
    <div class="toolbar mt"><input type="search" id="intq" placeholder="Ara: ad, okul, bölüm, TC…" value="${esc(intF.q)}"><select id="intst" aria-label="Durum"><option value="">Durum: hepsi</option>${['Devam ediyor', 'Başlayacak', 'Bitti', 'Tarih yok'].map(s => `<option>${s}</option>`).join('')}</select>
      <label class="chk"><input type="checkbox" id="intmiss" ${intF.miss ? 'checked' : ''}> Yalnız eksikli</label><span class="sub" id="intn"></span><span style="flex:1"></span><button class="btn" id="intcsv">CSV indir</button></div>
    <div id="intp" class="noprint"></div><div id="intt"></div>`);
  q('#intst').value = intF.st; q('#intst').onchange = e => { intF.st = e.target.value; drawT(); }; q('#intq').oninput = e => { intF.q = e.target.value.trim(); drawT(); }; q('#intmiss').onchange = e => { intF.miss = e.target.checked; drawT(); };
  q('#intnew').onclick = () => { sel = 0; drawP(); };
  qa('.intk [data-a]').forEach(b => b.onclick = async () => { const row = b.closest('.intk'), x = K.find(y => y.id === +row.dataset.k);
    if (b.dataset.a === 'cp') return navigator.clipboard.writeText(link(x.k)).then(() => toast('Link kopyalandı'), () => row.querySelector('input').select());
    if (!confirmTwice(b, 'Link iptal olsun mu?')) return; const r = await sb.from('intern_form_keys').delete().eq('id', x.id).select('id');
    if (r.error || !r.data || !r.data.length) return toast(r.error ? dbErr(r.error) : 'Silinemedi', true); toast('Link silindi'); viewInterns(); });
  q('#intkey') && (q('#intkey').onclick = e => busy(e.currentTarget, async () => { const x = await sb.rpc('intern_form_key_new', { p_label:q('#intlbl').value.trim() }); if (x.error) return toast(dbErr(x.error), true); toast('Yeni link üretildi'); viewInterns(); }));
  q('#intcsv').onclick = () => { const H = ['Ad soyad', 'TC kimlik no', 'E-posta', 'Telefon', 'Doğum tarihi', 'Okul', 'Bölüm', 'Eğitim durumu', 'SGK sicil no', 'İşe giriş', 'İşten çıkış', 'Adres', ...Object.values(INT_DOCS), 'Eksikler', 'Not'];
    const L = [H, ...vis().map(r => { const m = intMissing(r); return [r.full_name, r.tc_no, r.email, r.phone, r.birth_date, r.school, r.department, r.edu_status, r.sgk_no, r.start_date, r.end_date, r.address,
      ...Object.keys(INT_DOCS).map(k => { const d = (r.docs || {})[k] || {}; return d.ok ? 'Tamam' : d.url ? 'Kontrol bekliyor' : r.source === 'excel' ? 'Excel klasöründe' : 'Yok'; }), [...m.d.map(k => INT_DOCS[k]), ...m.f.map(k => INT_REQ[k])].join(', '), r.note]; })]
      .map(r => r.map(c => `"${csvSafe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const el = document.createElement('a'); el.href = URL.createObjectURL(new Blob(['﻿' + L], { type:'text/csv;charset=utf-8' })); el.download = `stajyerler-${today()}.csv`; el.click(); };
  drawT();
}
// herkese açık stajyer formu (giriş yok); anahtar yanlışsa sunucu reddeder
function renderInternForm(){
  const k = new URLSearchParams(location.hash.split('?')[1] || '').get('k') || '';
  $app.innerHTML = `<div class="auth"><div class="box" style="max-width:640px">
    <div class="brand" style="padding:0">${logo()}<div>Acrome<small>Stajyer bilgi formu</small></div></div>
    <h1 style="margin-top:18px">Stajyer bilgi formu</h1>
    <p class="note">Bilgilerin yalnız Acrome muhasebe ve yönetiminde görülür. Belgeleri PDF, JPG ya da PNG olarak seç (her biri en fazla 10 MB); Acrome'un belge klasörüne yüklenir. Eksik bir belgeyi sonra aynı TC kimlik no ile formu yeniden göndererek ekleyebilirsin.</p>
    <form id="isf" novalidate>
      <label class="f">Ad soyad<input name="full_name" required maxlength="120" autocomplete="name"></label>
      <label class="f">TC kimlik no<input name="tc_no" required maxlength="11" inputmode="numeric"></label>
      <label class="f">E-posta<input name="email" type="email" maxlength="200" autocomplete="email"></label>
      <label class="f">Telefon <span class="hint">başında 0 olmadan</span><input name="phone" maxlength="30" inputmode="tel" autocomplete="tel"></label>
      <label class="f">Doğum tarihi<input name="birth_date" type="date"></label>
      <label class="f">Okul<input name="school" maxlength="160"></label>
      <label class="f">Bölüm<input name="department" maxlength="120"></label>
      <label class="f">Eğitim durumu<select name="edu_status"><option value=""></option><option>Ön lisans</option><option>Lisans</option><option>Lisans mezunu</option><option>Yüksek lisans</option><option>Lise</option></select></label>
      <label class="f">SGK sicil no<input name="sgk_no" maxlength="40"></label>
      <label class="f">İşe giriş tarihi<input name="start_date" type="date"></label>
      <label class="f">İşten çıkış tarihi<input name="end_date" type="date"></label>
      <label class="f">İkamet adresi <span class="hint">Mah. Cad. Sok. No, İlçe / İl</span><textarea name="address" rows="2" maxlength="400"></textarea></label>
      ${Object.entries(INT_DOCS).map(([d, l]) => `<label class="f">${esc(l)} <span class="hint">PDF / JPG / PNG</span><input name="doc_${d}" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"></label>`).join('')}
      <label class="f">Not <span class="hint">isteğe bağlı</span><textarea name="note" rows="2" maxlength="1000"></textarea></label>
      <div class="err-box" id="iserr"></div>
      <button class="btn primary" type="submit">Gönder</button>
    </form></div></div>`;
  q('#isf').onsubmit = e => { e.preventDefault(); return busy(e, async () => { const f = new FormData(e.target), g = n => String(f.get(n) || '').trim(), err = q('#iserr'); err.textContent = ''; err.style.color = '';
    const p = { full_name:g('full_name'), tc_no:g('tc_no').replace(/\D/g, ''), email:g('email'), phone:g('phone'), birth_date:g('birth_date'), school:g('school'), department:g('department'), edu_status:g('edu_status'),
      sgk_no:g('sgk_no'), start_date:g('start_date'), end_date:g('end_date'), address:g('address'), note:g('note'), docs:{} };
    if (p.full_name.length < 3) return (err.textContent = 'Ad soyad gir.');
    if (!/^[1-9]\d{10}$/.test(p.tc_no)) return (err.textContent = 'TC kimlik no 11 haneli olmalı.');
    if (p.start_date && p.end_date && p.end_date < p.start_date) return (err.textContent = 'Çıkış tarihi girişten önce olamaz.');
    const files = Object.keys(INT_DOCS).map(d => [d, f.get('doc_' + d)]).filter(([, x]) => x && x.size);
    for (const [d, x] of files) { if (!['application/pdf', 'image/jpeg', 'image/png'].includes(x.type)) return (err.textContent = `${INT_DOCS[d]}: yalnız PDF, JPG ya da PNG.`);
      if (x.size > 10 * 1024 * 1024) return (err.textContent = `${INT_DOCS[d]}: dosya en fazla 10 MB olabilir.`); }
    if (files.length && !APP_CONFIG.internUploadUrl) return (err.textContent = 'Belge yükleme henüz açılmadı; belgeleri boş bırakıp gönder, sonra tekrar ekleyebilirsin.');
    // belgeler önce Acrome'un Drive klasörüne (Apps Script), dönen link kayda yazılır
    for (const [d, x] of files) { err.style.color = 'var(--muted)'; err.textContent = `${INT_DOCS[d]} yükleniyor…`;
      const b64 = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(x); });
      let res; try { res = await (await fetch(APP_CONFIG.internUploadUrl, { method:'POST', body:JSON.stringify({ k, tc:p.tc_no, name:p.full_name, doc:d, mime:x.type, data:b64 }) })).json(); } catch { res = { ok:false, error:'Yükleme sunucusuna ulaşılamadı.' }; }
      if (!res.ok) { err.style.color = ''; return (err.textContent = `${INT_DOCS[d]}: ${res.error || 'yüklenemedi'}`); }
      p.docs[d] = res.url; }
    err.style.color = ''; err.textContent = '';
    const { data, error } = await sb.rpc('intern_submit', { k, p });
    if (error) return (err.textContent = error.message);
    e.target.reset(); err.style.color = 'var(--green)'; err.textContent = data === 'yeni' ? 'Teşekkürler, bilgilerin kaydedildi.' : 'Teşekkürler, eksik bilgilerin kayda eklendi.'; }); };
}

// ---------------------------------------------------------------- EĞİTİM (ACR-LS-EG-01)
// q_trainings: eğitim planı ve gerçekleşen; kişi kendi eğitimini "Tamamladım" ile işaretler (q_training_done), herkes talep açar.
// Bütçe q_training_costs'ta, yalnız Muhasebe / Yönetici / Satış görür (veritabanı kuralı).
const EG_ST = { talep:'Talep', planlandi:'Planlandı', tamamlandi:'Tamamlandı', iptal:'İptal' }, EG_KIND = ['İç', 'Dış', 'Sertifikalı (dış)'], EG_SCOPE = { kisi:'Kişi', sirket:'Şirket geneli', proje:'Proje' };
const egLate = t => t.status === 'planlandi' && t.planned_date && t.planned_date < today();
const egExp = t => t.status === 'tamamlandi' && t.valid_until && t.valid_until < today();
const egPill = t => egLate(t) ? '<span class="pill sp-high">Gecikti</span>' : egExp(t) ? '<span class="pill p-amber">Süresi doldu</span>' : t.status === 'tamamlandi' ? '<span class="pill p-green">Tamamlandı</span>' : t.status === 'talep' ? '<span class="pill p-amber">Talep</span>' : `<span class="pill">${EG_ST[t.status] || ''}</span>`;
let egF = { q:'', who:'', dep:'', sc:'', st:'', y:String(new Date().getFullYear()), me:false };
async function viewTrainings(){
  const ed = can('kalite', 'admin'), bud = can('muhasebe', 'admin', 'sales'), me = S.profile.id;
  const [fc, a, c, pn, ppl] = await Promise.all([sb.from('record_files').select('training_id').not('training_id', 'is', null), sb.from('q_trainings').select('*').order('code'), bud ? sb.from('q_training_costs').select('*') : Promise.resolve({ data:[] }),
    kysPNames().catch(() => []), ed ? people().catch(() => []) : Promise.resolve([])]);
  const FN = {}; (fc.data || []).forEach(x => { FN[x.training_id] = (FN[x.training_id] || 0) + 1; });
  let T = a.data || [], C = Object.fromEntries((c.data || []).map(x => [x.training_id, x])), mode = null;
  const pName = id => { const p = (pn || []).find(x => x.id === id); return p ? p.code + ' · ' + (p.tag || p.name) : ''; };
  const who = t => t.person_name || (t.scope === 'sirket' ? 'Tüm ekip' : '');
  const yr = t => (t.done_date || t.planned_date || '').slice(0, 4);
  const vis = () => { const s = egF.q.toLocaleLowerCase('tr');
    return T.filter(t => (!egF.me || t.person_id === me || t.requested_by === me) && (!egF.who || who(t) === egF.who) && (!egF.dep || t.department === egF.dep)
      && (!egF.sc || (egF.sc.startsWith('p') ? String(t.project_id) === egF.sc.slice(1) : t.scope === egF.sc))
      && (!egF.st || (egF.st === 'gec' ? egLate(t) : egF.st === 'dol' ? egExp(t) : t.status === egF.st)) && (!egF.y || ['gec', 'dol', 'talep'].includes(egF.st) || yr(t) === egF.y || (!yr(t) && t.status !== 'iptal'))   // gecikmiş / süresi dolan / talep yıldan bağımsız
      && (!s || [t.code, who(t), t.topic, t.kind, t.reason, t.provider, t.department, pName(t.project_id), t.note].join(' ').toLocaleLowerCase('tr').includes(s))); };
  const kpis = () => { const Y = egF.y, inY = T.filter(t => t.status !== 'iptal' && t.status !== 'talep' && (!Y || yr(t) === Y)), done = inY.filter(t => t.status === 'tamamlandi');
    const hrs = done.reduce((s, t) => s + (+t.duration_hours || 0), 0), cs = inY.map(t => C[t.id]).filter(Boolean), sum = k => cs.reduce((s, x) => s + (+x[k] || 0), 0);
    return `<div class="kpis ${bud ? 'k5' : ''}" style="grid-template-columns:repeat(${bud ? 5 : 4},minmax(0,1fr))"><div class="kpi"><div class="l">Tamamlanma ${esc(Y || '')}</div><div class="v">${inY.length ? Math.round(100 * done.length / inY.length) : 0} %</div><div class="d">${done.length} / ${inY.length} eğitim</div></div>
      <div class="kpi"><div class="l">Tamamlanan</div><div class="v">${done.length}</div><div class="d">${Y ? Y + ' yılında' : 'tüm yıllar'}</div></div>
      <div class="kpi"><div class="l">Toplam süre</div><div class="v">${kFmt(hrs)}</div><div class="d">saat</div></div>
      <div class="kpi ${T.some(egLate) ? 'alert' : ''}"><div class="l">Geciken / talep</div><div class="v">${T.filter(egLate).length}</div><div class="d">${T.filter(t => t.status === 'talep').length} talep bekliyor · ${T.filter(egExp).length} süresi dolan</div></div>
      ${bud ? `<div class="kpi"><div class="l">Bütçe ${esc(Y || '')}</div><div class="v">${fmtMoney(sum('budget'), 'TRY')}</div><div class="d">harcanan ${fmtMoney(sum('spent'), 'TRY')}</div></div>` : ''}</div>`; };
  const drawT = () => { const V = vis();
    q('#egk').innerHTML = kpis(); q('#egn').textContent = V.length + ' / ' + T.length;
    q('#egt').innerHTML = V.length ? `<div class="tablewrap"><table><thead><tr>${['Kod', 'Kişi', 'Eğitim', 'Tür', 'Kapsam', 'Hedef', 'Durum', 'Süre', 'Geçerlilik', ...(bud ? ['Bütçe / harcanan'] : []), ''].map(h => `<th class="nosort">${h}</th>`).join('')}</tr></thead><tbody>${V.map(t => { const x = C[t.id];
      return `<tr style="cursor:default" data-t="${t.id}" class="${egLate(t) ? 'eg-late' : t.status === 'tamamlandi' && !egExp(t) ? 'eg-done' : ''}"><td class="mono nw">${esc(t.code || '')}</td><td>${esc(who(t))}${t.department ? `<div class="sub">${esc(t.department)}</div>` : ''}</td>
        <td><b style="font-weight:600">${esc(t.topic)}</b>${t.reason ? `<div class="sub">${esc(t.reason)}</div>` : ''}${t.provider ? `<div class="sub">${esc(t.provider)}${t.provider_url ? ` · <a href="${esc(safeUrl(t.provider_url))}" target="_blank" rel="noopener">web ↗</a>` : ''}</div>` : ''}</td>
        <td>${esc(t.kind || '')}</td><td>${esc(t.scope === 'proje' ? pName(t.project_id) || 'Proje' : EG_SCOPE[t.scope] || '')}</td><td class="nw">${t.planned_date ? fmtD(t.planned_date) : esc(t.planned_text || '—')}</td>
        <td class="nw">${egPill(t)}${t.status === 'iptal' && t.cancel_reason ? `<div class="sub" style="white-space:normal">${esc(t.cancel_reason)}</div>` : ''}${t.done_date ? `<div class="sub">${fmtD(t.done_date)}</div>` : ''}</td><td class="num">${t.duration_hours != null ? kFmt(+t.duration_hours) + ' sa' : ''}</td>
        <td class="nw">${t.valid_until ? fmtD(t.valid_until) : t.repeat_months ? t.repeat_months + ' ayda bir' : ''}</td>${bud ? `<td class="num nw">${x ? `${x.budget != null ? fmtMoney(x.budget, x.currency) : '—'}<div class="sub">${x.spent != null ? fmtMoney(x.spent, x.currency) : ''}</div>` : ''}</td>` : ''}
        <td class="nw">${ed || t.person_id === me ? `<button type="button" class="btn sm" data-a="f" title="Sertifika / belge">📎 ${FN[t.id] || 'Sertifika'}</button> ` : ''}${t.person_id === me && t.status === 'planlandi' ? '<button type="button" class="btn sm primary" data-a="d">Tamamladım</button> ' : ''}${ed ? '<button type="button" class="btn sm" data-a="e">Düzenle</button>' : bud ? '<button type="button" class="btn sm" data-a="b">Bütçe</button>' : ''}${!ed && t.status === 'talep' && t.requested_by === me ? ' <button type="button" class="btn sm" data-a="x">Talebi sil</button>' : ''}</td></tr>`; }).join('')}</tbody></table></div>`
      : `<div class="empty">${T.length ? 'Bu süzgeçle eğitim yok.' : 'Henüz eğitim kaydı yok.'}</div>`; };
  const drawP = () => { const p = q('#egp'); if (!mode) return (p.innerHTML = ''); const t = mode.t || {}, x = (mode.t && C[mode.t.id]) || {}, v = k => esc(t[k] ?? ''), today0 = today();
    const sel = (id, o, cur) => `<select id="${id}">${o.map(([k, l]) => `<option value="${esc(k)}" ${String(cur ?? '') === String(k) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const budF = bud ? `<label>Bütçe<input type="number" step="any" min="0" id="egb" value="${esc(x.budget ?? '')}"></label><label>Harcanan<input type="number" step="any" min="0" id="egs" value="${esc(x.spent ?? '')}"></label><label>Para birimi${sel('egc', [['TRY', 'TRY'], ['USD', 'USD'], ['EUR', 'EUR']], x.currency || 'TRY')}</label>` : '';
    if (mode.k === 'f') { p.innerHTML = `<section class="panel mt"><h2>${esc(t.code)} · ${esc(t.topic)} · sertifika</h2><div id="egfl"></div><p class="note">Yalnız eğitimi alan kişi, Kalite ve Yönetici görür. Yanlış yüklenen dosyayı Yönetici siler.</p><p><button type="button" class="btn" data-a="c">Kapat</button></p></section>`;
      const lf = async () => { const { data, error } = await sb.from('record_files').select('*').eq('training_id', t.id).order('id'); if (!q('#egfl')) return; if (error) return toast(dbErr(error), true); FN[t.id] = (data || []).length; drawT();
        fileList(q('#egfl'), data || [], { ...REC, kinds:{ sertifika:'Sertifika', diger:'Diğer' }, kind:'sertifika', prefix:'e/' + t.id, link:{ training_id:t.id }, canAdd:true, canDel:() => can('admin'), empty:'Sertifika eklenmemiş.', reload:lf }); };
      lf(); return p.scrollIntoView({ block:'nearest' }); }
    if (mode.k === 'd') p.innerHTML = `<section class="panel mt"><h2>${esc(t.code)} · ${esc(t.topic)} · tamamlandı</h2><form id="egf" class="kys" novalidate><div class="fgrid"><label>Tamamlanma tarihi<input type="date" id="egdd" value="${today0}" max="${today0}"></label><label>Süre (saat)<input type="number" step="0.5" min="0" id="egdh" value="${v('duration_hours')}"></label><label class="w3">Not <span class="hint">sertifika, kanıt yeri…</span><input type="text" id="egdn" maxlength="500"></label></div><p><button class="btn primary">Kaydet</button> <button type="button" class="btn" data-a="c">Vazgeç</button></p></form></section>`;
    else if (mode.k === 'b') p.innerHTML = `<section class="panel mt"><h2>${esc(t.code)} · ${esc(t.topic)} · bütçe</h2><form id="egf" class="kys" novalidate><div class="fgrid">${budF}</div><p><button class="btn primary">Kaydet</button> <button type="button" class="btn" data-a="c">Vazgeç</button></p></form></section>`;
    else if (mode.k === 'r') p.innerHTML = `<section class="panel mt"><h2>Eğitim talebi</h2><p class="note" style="margin-top:0">Talep Kalite'ye düşer; planlanınca listede "Planlandı" olur.</p><form id="egf" class="kys" novalidate><div class="fgrid">
      <label class="w2">Eğitim konusu<input type="text" id="eg_topic" maxlength="300"></label><label>Tür${sel('eg_kind', [['', ''], ...EG_KIND.map(k => [k, k])], '')}</label>
      <label class="w3">Gerekçe<input type="text" id="eg_reason" maxlength="500"></label><label>Eğitim veren kuruluş<input type="text" id="eg_provider" maxlength="200"></label><label>Web adresi<input type="url" id="eg_provider_url" maxlength="300"></label><label>İstenen tarih<input type="date" id="eg_planned_date"></label></div>
      <p><button class="btn primary">Talep gönder</button> <button type="button" class="btn" data-a="c">Vazgeç</button></p></form></section>`;
    else { const pp = [['', '— kişi seçin —'], ...(ppl || []).map(x => [x.id, x.name])];
      p.innerHTML = `<section class="panel mt"><h2>${mode.t ? esc(t.code) + ' düzenle' : 'Yeni eğitim'}</h2><form id="egf" class="kys" novalidate><div class="fgrid">
      <label>Kapsam${sel('eg_scope', Object.entries(EG_SCOPE), t.scope || 'kisi')}</label><label>Kişi${sel('eg_person_id', pp, t.person_id || '')}</label><label>Kişi (profilsiz / ekip) <input type="text" id="eg_person_name" maxlength="120" value="${t.person_id ? '' : v('person_name')}"></label>
      <label>Proje${sel('eg_project_id', [['', '—'], ...(pn || []).map(x => [x.id, x.code + ' · ' + (x.tag || x.name)])], t.project_id || '')}</label><label>Departman${sel('eg_department', [['', '—'], ...[...new Set([...KPI_DEPS, ...T.map(x => x.department).filter(Boolean)])].map(d => [d, d])], t.department || '')}</label><label>Tür${sel('eg_kind', [['', ''], ...EG_KIND.map(k => [k, k])], t.kind || '')}</label>
      <label class="w3">Eğitim konusu<input type="text" id="eg_topic" maxlength="300" value="${v('topic')}"></label><label class="w3">Gerekçe / gereklilik<input type="text" id="eg_reason" maxlength="500" value="${v('reason')}"></label>
      <label>Eğitim veren kuruluş<input type="text" id="eg_provider" maxlength="200" value="${v('provider')}"></label><label>Web adresi<input type="url" id="eg_provider_url" maxlength="300" value="${v('provider_url')}"></label><label>Tekrar süresi (ay)<input type="number" min="1" max="120" id="eg_repeat_months" value="${v('repeat_months')}"></label>
      <label>Hedef tarih<input type="date" id="eg_planned_date" value="${v('planned_date')}"></label><label>Tarihsiz plan <span class="hint">ör. yasal periyoda göre</span><input type="text" id="eg_planned_text" maxlength="100" value="${v('planned_text')}"></label><label>Durum${sel('eg_status', Object.entries(EG_ST).filter(([k]) => k !== 'iptal' || t.status === 'iptal'), t.status || 'planlandi')}</label>
      <label>Tamamlanma tarihi<input type="date" id="eg_done_date" value="${v('done_date')}"></label><label>Süre (saat)<input type="number" step="0.5" min="0" id="eg_duration_hours" value="${v('duration_hours')}"></label><label>Sertifika<input type="text" id="eg_certificate" maxlength="100" value="${v('certificate')}"></label>
      <label class="w2">Sertifika / kanıt yeri<input type="text" id="eg_cert_location" maxlength="300" value="${v('cert_location')}"></label><label>Etkinlik sonucu<input type="text" id="eg_effectiveness" maxlength="300" value="${v('effectiveness')}"></label>
      <label class="w3">Not<textarea id="eg_note" rows="2" maxlength="2000">${v('note')}</textarea></label>${budF}</div>
      <p><button class="btn primary">Kaydet</button> <button type="button" class="btn" data-a="c">Vazgeç</button>${mode.t ? ' <span style="flex:1"></span>' + (['iptal', 'tamamlandi'].includes(t.status) ? '' : '<button type="button" class="btn" data-a="can">İptal et</button> ') + (can('admin') ? '<button type="button" class="btn danger" data-a="del">Sil</button>' : '') : ''}</p></form></section>`; }
    p.scrollIntoView({ block:'nearest' });
    q('#egf').onsubmit = e => { e.preventDefault(); return busy(e, async () => { const g = id => (q('#' + id) || {}).value?.trim?.() ?? '', n = id => g(id) === '' ? null : +g(id);
      const saveCost = async id => { if (!bud) return true; const o = { training_id:id, budget:n('egb'), spent:n('egs'), currency:g('egc') || 'TRY' };
        if (o.budget == null && o.spent == null && !C[id]) return true; const r = await sb.from('q_training_costs').upsert(o).select('training_id'); if (r.error) { toast(dbErr(r.error), true); return false; } C[id] = { ...C[id], ...o }; return true; };
      if (mode.k === 'd') { const r = await sb.rpc('q_training_done', { p_id:t.id, p_date:g('egdd'), p_hours:n('egdh'), p_note:g('egdn') }); if (r.error) return toast(dbErr(r.error), true); toast('Tamamlandı olarak işaretlendi'); return viewTrainings(); }
      if (mode.k === 'b') { if (await saveCost(t.id)) { toast('Kaydedildi'); mode = null; drawP(); drawT(); } return; }
      const F = ['topic', 'kind', 'reason', 'provider', 'provider_url', 'planned_date'].concat(mode.k === 'r' ? [] : ['scope', 'person_name', 'project_id', 'department', 'planned_text', 'status', 'done_date', 'certificate', 'cert_location', 'effectiveness', 'note']);
      const o = {}; F.forEach(k => o[k] = g('eg_' + k) || null); if (!o.topic || o.topic.length < 2) return toast('Eğitim konusunu yazın', true);
      if (mode.k === 'r') Object.assign(o, { status:'talep', person_id:me, person_name:S.profile.full_name || S.profile.email, requested_by:me, scope:'kisi' });
      else { const pid = g('eg_person_id'); o.person_id = pid || null; if (pid) o.person_name = ((ppl || []).find(x => x.id === pid) || {}).name || null; o.project_id = o.project_id ? +o.project_id : null;
        o.repeat_months = n('eg_repeat_months'); o.duration_hours = n('eg_duration_hours'); if (o.status === 'tamamlandi' && !o.done_date) o.done_date = today(); if (o.scope === 'proje' && !o.project_id) return toast('Projeyi seçin', true); }
      const r = mode.t ? await sb.from('q_trainings').update(o).eq('id', t.id).select('id') : await sb.from('q_trainings').insert(o).select('id');
      if (r.error || !r.data || !r.data.length) return toast(r.error ? dbErr(r.error) : 'Kaydedilemedi', true);
      if (!(await saveCost(r.data[0].id))) return; toast(mode.k === 'r' ? 'Talep gönderildi' : 'Kaydedildi'); viewTrainings(); }); }; };
  shell('egitim', `<div class="pagehead"><div><h1>Eğitimler</h1><p class="lede">ACR-LS-EG-01 · Eğitim, yetkinlik ve sertifika takibi. Eğitimi alan kişi "Tamamladım" ile işaretler; herkes eğitim talep edebilir. Planı Kalite yönetir.</p></div>
    <div style="display:flex;gap:8px"><button class="btn" id="egreq">Eğitim talep et</button>${ed ? '<button class="btn primary" id="egnew">Yeni eğitim</button>' : ''}</div></div>
    ${a.error ? `<div class="empty">${esc(dbErr(a.error))}</div>` : ''}<div id="egk"></div>
    <div class="toolbar"><input type="search" id="egq" placeholder="Ara: eğitim, kişi, kuruluş…" value="${esc(egF.q)}"><select id="egy" aria-label="Yıl"><option value="">Tüm yıllar</option>${[...new Set([String(new Date().getFullYear()), ...T.map(yr).filter(Boolean)])].sort().reverse().map(y => `<option>${y}</option>`).join('')}</select>
      <select id="egst" aria-label="Durum"><option value="">Durum: hepsi</option><option value="gec">Gecikmiş</option><option value="dol">Süresi dolmuş</option>${Object.entries(EG_ST).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <select id="egw" aria-label="Kişi"><option value="">Kişi: herkes</option>${[...new Set(T.map(who).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'tr')).map(w => `<option>${esc(w)}</option>`).join('')}</select>
      <select id="egd" aria-label="Departman"><option value="">Departman: hepsi</option>${[...new Set(T.map(t => t.department).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'tr')).map(d => `<option>${esc(d)}</option>`).join('')}</select>
      <select id="egsc" aria-label="Kapsam"><option value="">Kapsam: hepsi</option><option value="kisi">Kişi</option><option value="sirket">Şirket geneli</option>${(pn || []).map(p => `<option value="p${p.id}">${esc(p.code + ' · ' + (p.tag || p.name))}</option>`).join('')}</select>
      <label class="chk"><input type="checkbox" id="egme" ${egF.me ? 'checked' : ''}> Yalnız benim</label><span class="sub" id="egn"></span><span style="flex:1"></span><button class="btn" id="egcsv">CSV indir</button></div>
    <div id="egp" class="noprint"></div><div id="egt"></div>`);
  [['#egy', 'y'], ['#egst', 'st'], ['#egw', 'who'], ['#egd', 'dep'], ['#egsc', 'sc']].forEach(([s, k]) => { q(s).value = egF[k]; q(s).onchange = e => { egF[k] = e.target.value; drawT(); }; });
  q('#egq').oninput = e => { egF.q = e.target.value.trim(); drawT(); }; q('#egme').onchange = e => { egF.me = e.target.checked; drawT(); };
  q('#egreq').onclick = () => { mode = { k:'r' }; drawP(); }; q('#egnew') && (q('#egnew').onclick = () => { mode = { k:'n' }; drawP(); });
  q('#egcsv').onclick = () => { const H = ['Kod', 'Kişi', 'Departman', 'Kapsam', 'Proje', 'Eğitim', 'Tür', 'Gerekçe', 'Kuruluş', 'Web', 'Hedef', 'Durum', 'Tamamlanma', 'Süre (saat)', 'Sertifika', 'Kanıt yeri', 'Geçerlilik', 'Tekrar (ay)', 'Etkinlik', ...(bud ? ['Bütçe', 'Harcanan', 'Para birimi'] : [])];
    const L = [H, ...vis().map(t => { const x = C[t.id] || {}; return [t.code, who(t), t.department, EG_SCOPE[t.scope], pName(t.project_id), t.topic, t.kind, t.reason, t.provider, t.provider_url, t.planned_date || t.planned_text, egLate(t) ? 'Gecikti' : EG_ST[t.status], t.done_date, t.duration_hours, t.certificate, t.cert_location, t.valid_until, t.repeat_months, t.effectiveness, ...(bud ? [x.budget, x.spent, x.currency] : [])]; })]
      .map(r => r.map(c => `"${csvSafe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const el = document.createElement('a'); el.href = URL.createObjectURL(new Blob(['﻿' + L], { type:'text/csv;charset=utf-8' })); el.download = `egitimler-${today()}.csv`; el.click(); };
  q('#egp').onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'c') { mode = null; drawP(); }
    else if (b.dataset.a === 'can') qCancel(b, 'q_trainings', mode.t.id, viewTrainings);
    else if (b.dataset.a === 'del') { if (!confirmTwice(b, 'Emin misin?')) return; const r = await sb.from('q_trainings').delete().eq('id', mode.t.id).select('id'); if (r.error || !r.data || !r.data.length) return toast(r.error ? dbErr(r.error) : 'Silinemedi', true); toast('Silindi'); viewTrainings(); } };
  q('#egt').onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; const t = T.find(x => x.id === +b.closest('tr').dataset.t);
    if (b.dataset.a === 'x') { if (!confirmTwice(b, 'Emin misin?')) return; const r = await sb.from('q_trainings').delete().eq('id', t.id).select('id'); if (r.error || !r.data || !r.data.length) return toast(r.error ? dbErr(r.error) : 'Silinemedi', true); toast('Talep silindi'); return viewTrainings(); }
    mode = { k:b.dataset.a === 'e' ? 'e' : b.dataset.a, t }; drawP(); };
  drawT();
}

// ---------------------------------------------------------------- KALİTE BELGELERİ (KYS)
// Belge içeriği veritabanındadır (kys_content); depo herkese açık olduğu için burada yalnız görüntüleyici var.
// Projeler kys_projects'te. Projeye özel belgeler (META.projectFile.docs) her projede kys_records 'doc' kaydıdır; numarası şablon kodu + proje kodu,
// revizyon ve yayın tarihi veritabanı tetikleyicisinde verilir. İçerikle yayınlanan projenin belgeleri içerikte durur (item.pk = proje kodu).
const KYS_KN = { doc:'Doküman', form:'Form', register:'Kayıt / Liste', report:'Rapor' };
const KYS_KS = { doc:'DOK', form:'FORM', register:'KAYIT', report:'RAPOR' };
const KYS_GRP = { doc:'Prosedürler, planlar ve talimatlar', form:'Formlar', register:'Kayıtlar ve listeler', report:'Raporlar' };
// güncel kaydı Acrome ERP yazılımında tutulan belgeler: belgedeki döküm yayın tarihindeki durumdur
const KYS_LIVE = { 'ACR-FR-UY-01':['#/uygunsuzluk', 'Uygunsuzluklar'], 'ACR-LS-UY-01':['#/uygunsuzluk', 'Uygunsuzluklar'], 'ACR-LS-UY-90':['#/rma', 'RMA kayıtları'], 'ACR-RP-UY-90':['#/support-rapor', 'Support raporu'],
  'ACR-LS-KF-90':['#/pcb/versiyon', 'PCB versiyonları'], 'ACR-LS-UR-91':['#/pcb/takip', 'PCB takip kayıtları'], 'ACR-LS-UR-90':['#/checklist-sablon', 'Checklist şablonları'], 'ACR-LS-KD-90':['#/motor-test', 'Motor testleri'],
  'ACR-LS-TD-90':['#/tedarikciler', 'Tedarikçiler'], 'ACR-LS-TD-01':['#/tedarikciler', 'Tedarikçiler (onay durumu ve puan)'], 'ACR-LS-KL-01':['#/kalibrasyon', 'Kalibrasyon'], 'ACR-LS-KY-02':['#/kalite/hedefler', 'Süreç hedefleri'], 'ACR-LS-EG-01':['#/egitim', 'Eğitimler'] };
const KYS_ROWS_LIVE = { 'ACR-LS-RK-01':1, 'ACR-LS-RK-03':1, 'ACR-LS-RK-04':1 };      // satırları veritabanında tutulan listeler (kysRisk)
const KYS_HDR = [{ l:'Kayıt no', t:'text', ro:1 }, { l:'Tarih', t:'date' }, { l:'Proje / kapsam', t:'text', proj:1 }, { l:'Kayıt sahibi', t:'text' }, { l:'Durum', t:'select', o:['Açık', 'İncelemede', 'Kapandı'] }, { l:'Kanıt / ERP bağlantısı', t:'text' }];
const KYS_PST = { aktif:'Aktif', tamamlandi:'Tamamlandı', askida:'Askıda', iptal:'İptal' };
const KYS_PKIND = { musteri:'Müşteri projesi', arge:'Ar-Ge projesi', ic:'İç proje' };
const kBlank = s => /^\s*\[[^\]]*\]\s*$/.test(String(s ?? '')) ? '' : s;
const kSafe = s => esc(kBlank(s)).replace(/&lt;(\/?)(b|i|ul|ol|li|br|code)\s*\/?&gt;/g, '<$1$2>').replace(/&amp;(lt|gt|amp|quot|#\d+);/g, '&$1;');   // içerikteki &lt; vb. çift kaçmasın
const kText = s => esc(s || '').replace(/\n/g, '<br>');
// form metnindeki yer tutucular projeden doldurulur; kayıt anahtarı ham metinle kalır (proje değişse de kayıt açılır)
const kVars = (s, p) => String(s ?? '').replace(/\{\{(musteri|Musteri|proje|kalite|Kalite)\}\}/g, (m, k) => { const lo = k.toLowerCase(), up = k !== lo;
  const v = lo === 'musteri' ? (p && p.customer ? p.customer.split(/\s+/)[0] : '') : lo === 'proje' ? kPName(p) : p && p.quality_lead || '';
  return v || (lo === 'musteri' ? (up ? 'Müşteri' : 'müşteri') : lo === 'proje' ? (up ? 'Proje' : 'proje') : up ? 'Kalite sorumlusu' : 'kalite sorumlusu'); });
const kDateIn = v => { const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(String(v || '').trim()); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : String(v || ''); };   // eski kayıtlar gg.aa.yyyy
const kNum = x => { const n = parseFloat(String(x).replace(',', '.')); return isFinite(n) ? n : null; };
const kFmt = x => x == null ? '' : (Math.round(x * 100) / 100).toLocaleString('tr-TR');
const kLogo = '<svg width="30" height="30" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31.5" fill="#C41E2A"/><path fill="#fff" d="M14.8 42.5h5.8l13.2-33.1h-5.7zM32.9 12.6l1.3-3 11.1 32.9h-3.8zM14 46h33.8v3.3H14z"/></svg>';
let kysMode = 'proj', kysQ = '', kysRec = null;
async function kysLoad(force){
  if (S.kys && !force) return S.kys;
  const [{ data, error }, pr] = await Promise.all([sb.from('kys_content').select('*').maybeSingle(), sb.from('kys_projects').select('*').order('code')]);
  if (error || !data) return (S.kys = null);
  return (S.kys = kysBuild(data, pr.data || []));
}
function kysBuild(data, P){
  const M = (data.modules || []).map(m => ({ ...m, items:[...(m.items || [])] })).sort((a, b) => a.order - b.order);
  (data.extra || []).forEach(x => { const m = M.find(mm => mm.id === x.module); if (!m) return; if (x.first) m.items.unshift(x.item); else m.items.push(x.item); });
  const ITEMS = []; M.forEach((m, i) => { m._no = String(i + 1).padStart(2, '0'); m.items.forEach(it => { it._m = m; ITEMS.push(it); }); });
  const PT = (data.meta || {}).projectFile || {};
  return { M, ITEMS, BY:Object.fromEntries(ITEMS.map(i => [i.code, i])), META:data.meta || {}, at:data.updated_at, by:data.updated_by_name,
    P, PT:{ chain:PT.chain || [], docs:PT.docs || {} } };
}
const kPj = (K, id) => K.P.find(p => p.id === +id) || null;
const kPjCode = (K, c) => c ? K.P.find(p => p.code === c) || null : null;
const kPName = p => p ? p.tag || p.name : '';
const kOwn = (K, P) => !!P && K.ITEMS.some(i => i.pk === P.code);        // belgeleri yayınlanan içerikte duran proje
const kInst = (K, P, code) => !!(P && K.PT.docs[code] && K.BY[code] && !kOwn(K, P));    // projenin Acrome ERP yazılımında tutulan kendi belgesi
const kDate = (K, it) => it.date || K.META.date || '';
const kRange = p => [p.start_date, p.end_date].filter(Boolean).map(fmtD).join(' – ');
const kHref = (code, P) => P ? `#/kalite/proje/${P.id}/${encodeURIComponent(code)}` : `#/kalite/i/${encodeURIComponent(code)}`;
const kKind = k => KYS_KS[k] ? `<span class="kind k-${k}">${KYS_KS[k]}</span>` : '';
const kType = i => i.docType || KYS_KN[i.kind];
// şirket geneli prosedür: sahibi yok, raporlardan ayrı çerçeveyle basılır
const kProc = i => i.docType === 'Prosedür';
// içerikteki kaynak bilgisi belgenin sonunda Referanslar bölümünde
const kRefs = src => src ? `<div class="sec krefs"><h3>Referanslar</h3><p class="small">${kSafe(src)}</p></div>` : '';
const kCard = (K, i, P) => { const pp = kPjCode(K, i.pk);
  return `<a class="card" href="${kHref(i.code, P)}"><div>${kKind(i.kind)} <code class="small">${esc(i.no || i.code)}</code> ${pp && !P ? `<span class="pill p-brand">${esc(kPName(pp))}</span>` : ''}</div><div class="t">${esc(i.title)}</div><div class="m">${esc(kType(i))} · Rev ${esc(i.rev || '00')} · ${esc(i.owner)}</div></a>`; };
const kTblRaw = (cols, rows) => `<div class="tablewrap"><table><thead><tr>${cols.map(c => `<th class="nosort">${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${kSafe(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const kCell = (K, c) => { const t = String(c ?? ''); if (/^@[a-z-]+$/.test(t)) { const m = K.M.find(x => x.id === t.slice(1)); return m ? `<a href="#/kalite/m/${esc(m.id)}">${m._no} · ${esc(m.title)}</a>` : ''; } return kSafe(t); };
const kTbl = (K, cols, rows, reg) => `<div class="tablewrap"><table><thead><tr>${(cols || []).map(c => `<th class="nosort">${esc(c)}</th>`).join('')}</tr></thead><tbody>${(rows || []).map(r => `<tr>${r.map(c => `<td${/^[A-ZÇĞİÖŞÜ0-9][A-ZÇĞİÖŞÜa-z0-9.#\-\/]{0,19}$/.test(String(c)) ? ' class="nw"' : ''}>${kCell(K, c)}</td>`).join('')}</tr>`).join('') || (reg ? `<tr><td colspan="${(cols || []).length}" class="empty">Belgede kayıt satırı yok</td></tr>` : '')}</tbody></table></div>`;
const kSecs = ss => (ss || []).map(s => `<div class="sec"><h3>${esc(s.h)}</h3><div class="p">${kSafe(s.p)}</div></div>`).join('');
const kTables = (K, it) => [].concat(it.table || [], it.tables || []).map(t => `${t.caption ? `<div class="cap">${esc(t.caption)}</div>` : ''}${kTbl(K, t.columns, t.rows)}`).join('');
const kHist = (K, it) => `<div class="sec khist"><h3>Revizyon geçmişi</h3>${kTblRaw(['Rev', 'Tarih', 'Açıklama'], (it.history || [[it.rev || '00', kDate(K, it), 'İlk yayın']]).slice().reverse())}</div>`;
const kLive = it => KYS_LIVE[it.code] && !extOnly() ? `<p class="banner info noprint">Güncel kayıtlar Acrome ERP yazılımında tutulur: <a href="${KYS_LIVE[it.code][0]}">${KYS_LIVE[it.code][1]} →</a>${it.kind === 'form' ? '' : ' Aşağıdaki döküm belgenin yayın tarihindeki durumdur.'}</p>` : '';
const kHead = (K, it, o) => `<div class="dochead"><div class="lg">${kLogo}ACROME</div><div class="tt">${esc(o.title)}<small>${esc(o.proj || (kProc(it) ? '' : kType(it)))}</small></div>
  <div class="mt"><div><b>Doküman no</b><span>${esc(o.no)}</span></div><div><b>Revizyon</b><span>${esc(o.rev)}</span></div><div><b>Yayın tarihi</b><span>${esc(o.date)}</span></div>${kProc(it) ? '' : `<div><b>Doküman sahibi</b><span>${esc(it.owner)}</span></div>`}<div><b>Süreç</b><span>${it._m._no}</span></div></div></div>`;

function kysNav(K, sub, code){
  const cur = sub === 'm' ? code : sub === 'i' && K.BY[code] ? K.BY[code]._m.id : '';
  return `<div class="toolbar noprint knav"><div class="seg"><a class="segl ${!sub ? 'on' : ''}" href="#/kalite">Genel bakış</a><a class="segl ${sub === 'belgeler' ? 'on' : ''}" href="#/kalite/belgeler">Doküman listesi</a><a class="segl ${sub === 'proje' ? 'on' : ''}" href="#/kalite/proje">Projeler</a><a class="segl ${sub === 'denetim' ? 'on' : ''}" href="#/kalite/denetim">Denetim paketi</a></div>
    <select id="kmsel" aria-label="Süreç"><option value="">Süreç seç…</option>${K.M.map(m => `<option value="${esc(m.id)}" ${cur === m.id ? 'selected' : ''}>${m._no} · ${esc(m.title)}</option>`).join('')}</select></div>`;
}
function kysHome(K){
  const cnt = k => K.ITEMS.filter(i => i.kind === k).length, act = K.P.filter(p => p.status === 'aktif');
  return `<div class="pagehead"><div><h1>Kalite Yönetim Sistemi</h1><p class="lede">${(K.META.intro || '').split('\n').map(esc).join('<br>')}</p></div>
    <div class="noprint" style="display:flex;gap:8px;flex-wrap:wrap">${K.BY['ACR-LS-KY-90'] ? '<a class="btn" href="#/kalite/i/ACR-LS-KY-90">Takip listesini aç</a>' : ''}<a class="btn" href="#/kalite/proje/yeni">Yeni proje başlat</a><a class="btn" href="#/kalite/yukle">İçeriği güncelle</a></div></div>
  <div class="kpis k5"><div class="kpi"><div class="l">Süreç</div><div class="v">${K.M.length}</div><div class="d">tanımlı süreç</div></div>
  <div class="kpi"><div class="l">Prosedür / plan / talimat</div><div class="v">${cnt('doc')}</div><div class="d">yürürlükte</div></div>
  <div class="kpi"><div class="l">Form</div><div class="v">${cnt('form')}</div><div class="d">kontrollü form</div></div>
  <div class="kpi"><div class="l">Kayıt / liste</div><div class="v">${cnt('register')}</div><div class="d">kayıt, envanter, matris</div></div>
  <div class="kpi"><div class="l">Rapor</div><div class="v">${cnt('report')}</div><div class="d">periyodik</div></div></div>
  <div class="grid g2"><div class="panel"><div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline"><h3>Aktif projeler</h3><a href="#/kalite/proje">Tüm projeler →</a></div>
    ${act.length ? act.map(p => `<div style="margin-top:8px"><a href="#/kalite/proje/${p.id}"><b>${esc(p.name)}</b></a> <code class="small">${esc(p.code)}</code><div class="small">${esc(p.short || [KYS_PKIND[p.kind], p.customer].filter(Boolean).join(' · '))}</div></div>`).join('') : '<p class="small">Aktif proje yok. <a href="#/kalite/proje/yeni">Yeni proje aç →</a></p>'}</div>
  <div class="panel"><h3>Bana atanmış formlar ve görevler</h3><div id="kmine"><p class="small">Yükleniyor…</p></div>
    <p class="small" style="margin:10px 0 0">Doküman kodu: ACR-<b>TÜR</b>-<b>SÜREÇ</b>-NN · PR prosedür, PL plan, TL talimat, FR form, LS liste / kayıt, RP rapor. Projeye özel belgelerde sona proje kodu eklenir (ACR-PL-PY-01-<b>PROJE</b>). Basılı kopyalar kontrolsüzdür; güncel sürüm bu sayfadadır.</p></div></div>
  <h2>Süreçler</h2><div class="cards">${K.M.map(m => `<a class="card" href="#/kalite/m/${esc(m.id)}"><div class="m">Süreç ${m._no} · Sorumlu: ${esc(m.owner)}</div><div class="t">${esc(m.title)}</div><div class="m">${['doc', 'form', 'register', 'report'].map(k => { const n = m.items.filter(i => i.kind === k).length; return n ? `${n} ${KYS_KN[k].toLocaleLowerCase('tr')}` : ''; }).filter(Boolean).join(' · ')}</div></a>`).join('')}</div>
  <p class="small noprint" style="margin-top:18px">${esc(K.META.docNo || '')} · Rev ${esc(K.META.rev || '')} · ${esc(K.META.date || '')}${K.at ? ` · içerik yüklendi ${fmtDT(K.at)}${K.by ? ', ' + esc(K.by) : ''}` : ''}</p>`;
}
// K-3: kişiye atanmış işler; sıra: 14 gün içinde gelen, gecikmiş, ileri tarihli, tarihsiz
async function kysMine(K){
  const box = q('#kmine'); if (!box) return;
  const me = S.profile.id, nm = String(S.profile.full_name || '').trim().toLocaleLowerCase('tr'), get = p => p.then(r => r.data || [], () => []), dueK = {};
  K.ITEMS.filter(i => i.kind === 'form').forEach(i => (i.groups || []).forEach((g, gi) => (g.fields || []).forEach(f => { if (f.due && !dueK[i.code]) dueK[i.code] = (g.k || g.h || 'g' + gi) + ':' + f.l; })));
  const [KP0, N, F, RK, T, D] = await Promise.all([canKpi() ? get(sb.from('q_kpis').select('id,code,indicator,next_due').eq('active', true).eq('owner_id', me)) : [],
    get(sb.from('ncr').select('id,no,title,status,action_due,responsible_id,action_owner_id').in('status', NCR_OPEN).or(`responsible_id.eq.${me},action_owner_id.eq.${me}`)),
    get(sb.from('kys_records').select('id,code,record_no,status,project_id,data,created_by').eq('kind', 'form').neq('status', 'Kapandı').is('cancelled_at', null)),
    get(sb.from('kys_records').select('id,code,data').eq('kind', 'row').in('code', ['ACR-LS-RK-03', 'ACR-LS-RK-04']).eq('data->>owner_id', me)),
    get(sb.from('q_trainings').select('id,code,topic,status,planned_date').eq('person_id', me).eq('status', 'planlandi')),
    get(sb.from('q_devices').select('id,code,name,next_cal_date').eq('owner_id', me).eq('cal_required', true).eq('status', 'kullanimda'))]);
  const L = [];
  KP0.forEach(k => L.push({ d:k.next_due, k:'Süreç hedefi', t:`${k.code} · ${k.indicator}`, s:'Ölçüm girilecek', h:'#/kalite/hedefler', kp:k.id }));
  N.forEach(n => L.push({ d:n.action_due, k:'Uygunsuzluk', t:`${n.no || '#' + n.id} · ${n.title || ''}`, s:NCR_ST[n.status] || n.status, h:'#/uygunsuzluk/' + n.id }));
  F.forEach(r => { const v = (r.data || {}).v || {}, own = String(v['h:Kayıt sahibi'] || '').trim().toLocaleLowerCase('tr');
    if (own ? own !== nm : r.created_by !== me) return; const d = kDateIn(v[dueK[r.code]] || '');
    L.push({ d:/^\d{4}-\d\d-\d\d$/.test(d) ? d : '', k:'Form', t:`${r.record_no || r.code} · ${(K.BY[r.code] || {}).title || ''}`, s:r.status || '', h:kHref(r.code, kPj(K, r.project_id)) + '?r=' + r.id }); });
  RK.filter(r => RK_OPEN.includes((r.data || {}).st || 'Açık')).forEach(r => L.push({ d:/^\d{4}-/.test(r.data.due || '') ? r.data.due : '', k:'Risk aksiyonu', t:`${(r.data.row || [])[0] || r.code} · ${(r.data.row || [])[2] || ''}`, s:r.data.st || 'Açık', h:kHref(r.code) }));
  T.forEach(t => L.push({ d:t.planned_date, k:'Eğitim', t:`${t.code || ''} · ${t.topic}`, s:'Planlandı', h:'#/egitim' }));
  D.forEach(x => L.push({ d:x.next_cal_date, k:'Kalibrasyon', t:`${x.code || ''} · ${x.name || ''}`, s:'Sonraki kalibrasyon', h:'#/kalibrasyon/' + x.id }));
  const T0 = today(), T14 = addDays(T0, 14), b = x => !x.d ? 3 : x.d < T0 ? 1 : x.d <= T14 ? 0 : 2;
  L.sort((x, y) => b(x) - b(y) || String(x.d).localeCompare(String(y.d)));
  let all = false;
  const draw = () => { const V = all ? L : L.slice(0, 10);
    box.innerHTML = L.length ? `<div class="tablewrap"><table><thead><tr>${['Tarih', 'Tür', 'Kayıt', 'Durum'].map(c => `<th class="nosort">${c}</th>`).join('')}</tr></thead><tbody>${V.map(x => `<tr style="cursor:default"><td class="nw">${x.d ? `<span class="${b(x) === 1 ? 'late-txt' : ''}">${fmtD(x.d)}</span>${b(x) === 1 ? '<div class="sub">gecikti</div>' : ''}` : '<span class="sub">—</span>'}</td><td class="nw">${x.k}</td><td><a href="${esc(x.h)}"${x.kp ? ` data-kp="${x.kp}"` : ''}>${esc(x.t)}</a></td><td>${esc(x.s)}</td></tr>`).join('')}</tbody></table></div>${L.length > 10 ? `<p class="small" style="margin:8px 0 0"><button type="button" class="btn sm" id="kmall">${all ? 'İlk 10' : `Tümü (${L.length})`}</button></p>` : ''}`
      : '<p class="small">Size atanmış açık form ya da görev yok.</p>';
    q('#kmall') && (q('#kmall').onclick = () => { all = !all; draw(); }); };
  box.onclick = e => { const a = e.target.closest('a[data-kp]'); if (a) { kpSel = +a.dataset.kp; kpMode = ''; } };
  draw();
}
function kysModule(K, id){
  const m = K.M.find(x => x.id === id); if (!m) return '<h1>Süreç bulunamadı</h1><p><a href="#/kalite">Kalite Panosuna dön</a></p>';
  return `<div class="crumbs"><a href="#/kalite">Kalite Yönetim Sistemi</a> / Süreç ${m._no}</div><h1>${esc(m.title)}</h1>
  <p class="lede">${kSafe(m.summary)}</p><p class="small">Süreç sorumlusu: <b style="color:var(--ink)">${esc(m.owner)}</b></p>
  ${m.flow ? `<div class="flow">${m.flow.map(s => `<span>${esc(s)}</span>`).join('<i>→</i>')}</div>` : ''}
  ${['doc', 'form', 'register', 'report'].map(k => { const g = m.items.filter(i => i.kind === k); return g.length ? `<h2>${KYS_GRP[k]}</h2><div class="cards">${g.map(i => kCard(K, i)).join('')}</div>` : ''; }).join('')}
  ${m.items.some(i => i.kind === 'form' && i.header && !KYS_LIVE[i.code]) ? '<div id="kmrecs" class="noprint"></div>' : ''}`;
}
// FR-UR-01 günlük ortam ölçümleri: zamana bağlı çizgi, kabul aralığı bandı (ACR-TL-UR-01)
const UR_TBL = 'B. Günlük ölçümler:Günlük kontrol tablosu (kabul aralıkları ACR-TL-UR-01):';
function kUrPoints(R){ const P = [];
  R.filter(r => r.code === 'ACR-FR-UR-01').forEach(r => { const v = (r.data || {}).v || {}, area = v['A. Kayıt bilgisi:Alan'] || '';
    for (let i = 0; i < 400; i++) { const g = j => String(v[UR_TBL + i + ':' + j] ?? '').trim(); if (!Object.keys(v).some(k => k.startsWith(UR_TBL + i + ':'))) break;
      const d = kDateIn(g(0)); if (!/^\d{4}-\d\d-\d\d$/.test(d)) continue; const tm = /^\d{1,2}[:.]\d\d/.test(g(1)) ? g(1).replace('.', ':').padStart(5, '0') : '12:00';
      P.push({ t:new Date(d + 'T' + tm + ':00').getTime(), d, tm, c:kNum(g(2)), h:kNum(g(3)), area, no:r.record_no }); } });
  return P.sort((a, b) => a.t - b.t); }
function kUrChart(P, key, lo, hi, unit, title){
  const pts = P.filter(p => p[key] != null); if (!pts.length) return '';
  const W = 640, H = 170, L = 40, Rr = 10, T = 12, B = 26, vs = pts.map(p => p[key]), mn = Math.min(lo - 5, ...vs), mx = Math.max(hi + 5, ...vs), t0 = pts[0].t, t1 = Math.max(pts[pts.length - 1].t, t0 + 864e5);
  const x = t => L + (W - L - Rr) * (t - t0) / (t1 - t0), y = v => T + (H - T - B) * (mx - v) / (mx - mn), out = pts.filter(p => p[key] < lo || p[key] > hi).length;
  return `<figure class="panel" style="margin:0"><figcaption><b>${title}</b><div class="sub">${pts.length} ölçüm · kabul ${lo}–${hi} ${unit}${out ? ` · <span class="late-txt">${out} aralık dışı</span>` : ''}</div></figcaption>
    <svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(title)}"><rect x="${L}" y="${y(hi)}" width="${W - L - Rr}" height="${y(lo) - y(hi)}" fill="var(--green-soft)"/>
    ${[mn, lo, hi, mx].map(v => `<text x="${L - 4}" y="${y(v) + 4}" text-anchor="end" font-size="10" fill="var(--muted, #888)">${Math.round(v)}</text>`).join('')}
    <text x="${L}" y="${H - 6}" font-size="10" fill="var(--muted, #888)">${fmtD(pts[0].d)}</text><text x="${W - Rr}" y="${H - 6}" font-size="10" text-anchor="end" fill="var(--muted, #888)">${fmtD(pts[pts.length - 1].d)}</text>
    <polyline fill="none" stroke="var(--brand, #C41E2A)" stroke-width="1.5" points="${pts.map(p => `${x(p.t).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ')}"/>
    ${pts.map(p => `<circle cx="${x(p.t).toFixed(1)}" cy="${y(p[key]).toFixed(1)}" r="3" fill="${p[key] < lo || p[key] > hi ? 'var(--red)' : 'var(--brand, #C41E2A)'}"><title>${esc(fmtD(p.d) + ' ' + p.tm + ' · ' + p[key] + ' ' + unit + (p.area ? ' · ' + p.area : '') + ' · ' + (p.no || ''))}</title></circle>`).join('')}</svg></figure>`;
}
// sürecin formlarıyla açılmış kayıtlar: süzgeç (form, durum, proje, sahibi); içerikte due:true olan tarih geçtiyse ve kayıt kapanmadıysa kırmızı
async function kysModRecs(K, id){
  const m = K.M.find(x => x.id === id), box = q('#kmrecs'); if (!m || !box) return;
  const forms = m.items.filter(i => i.kind === 'form' && i.header && !KYS_LIVE[i.code]), dueK = {};
  forms.forEach(i => (i.groups || []).forEach((g, gi) => (g.fields || []).forEach(f => { if (f.due && !dueK[i.code]) dueK[i.code] = (g.k || g.h || 'g' + gi) + ':' + f.l; })));
  const { data, error } = await sb.from('kys_records').select('id,code,record_no,status,project_id,data,updated_at').eq('kind', 'form').in('code', forms.map(i => i.code)).is('cancelled_at', null).order('id', { ascending:false });
  const R = (data || []).map(r => { const v = (r.data || {}).v || {}, due = kDateIn(v[dueK[r.code]] || ''); return { ...r, own:String(v['h:Kayıt sahibi'] || '').trim(), due:/^\d{4}-\d\d-\d\d$/.test(due) ? due : '' }; });
  const F = { f:'', st:'acik', p:'', o:'' }, owners = [...new Set(R.map(r => r.own).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const late = r => r.due && r.due < today() && r.status !== 'Kapandı';
  const draw = () => { const V = R.filter(r => (!F.f || r.code === F.f) && (!F.st || (F.st === 'acik' ? r.status !== 'Kapandı' : F.st === 'gec' ? late(r) : r.status === F.st)) && (!F.p || String(r.project_id || 0) === F.p) && (!F.o || r.own === F.o));
    q('#kmt').innerHTML = V.length ? `<div class="tablewrap"><table><thead><tr>${['Kayıt no', 'Form', 'Proje', 'Sahibi', 'Durum', 'Sonraki gözden geçirme', 'Son değişiklik'].map(c => `<th class="nosort">${c}</th>`).join('')}</tr></thead><tbody>${V.map(r => { const P = kPj(K, r.project_id);
      return `<tr style="cursor:default"${late(r) ? ' class="rk-late"' : ''}><td class="mono nw"><a href="${kHref(r.code, P)}?r=${r.id}">${esc(r.record_no || r.code)}</a></td><td>${esc((K.BY[r.code] || {}).title || r.code)}</td><td>${esc(P ? P.code : 'Şirket geneli')}</td><td>${esc(r.own)}</td><td>${esc(r.status || '')}</td><td class="nw">${r.due ? fmtD(r.due) + (late(r) ? '<div class="sub">gecikti</div>' : '') : '<span class="sub">—</span>'}</td><td class="sub nw">${fmtD((r.updated_at || '').slice(0, 10))}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="note">Bu süzgeçle kayıt yok.</p>'; };
  const UP = forms.some(i => i.code === 'ACR-FR-UR-01') ? kUrPoints(R) : [];
  box.innerHTML = `${UP.length ? `<h2>Ortam koşulları <span class="sub">ACR-FR-UR-01 kayıtlarından</span></h2><div class="grid g2" style="margin-bottom:14px">${kUrChart(UP, 'c', 18, 28, '°C', 'Sıcaklık')}${kUrChart(UP, 'h', 30, 70, '%RH', 'Bağıl nem')}</div>` : ''}
  <h2>Form kayıtları <span class="tcount">${R.length}</span></h2>${error ? `<div class="empty">${esc(dbErr(error))}</div>` : ''}
    <div class="toolbar"><select id="kmf" aria-label="Form"><option value="">Form: tümü</option>${forms.map(i => `<option value="${esc(i.code)}">${esc(i.code)} · ${esc(i.title)}</option>`).join('')}</select>
    <select id="kms" aria-label="Durum"><option value="acik">Açık + incelemede</option><option value="gec">Gözden geçirmesi gecikmiş</option><option value="">Durum: tümü</option>${KYS_HDR.find(f => f.l === 'Durum').o.map(o => `<option>${o}</option>`).join('')}</select>
    <select id="kmp" aria-label="Proje"><option value="">Proje: tümü</option><option value="0">Şirket geneli</option>${K.P.map(p => `<option value="${p.id}">${esc(p.code)} · ${esc(kPName(p))}</option>`).join('')}</select>
    <select id="kmo" aria-label="Sahibi"><option value="">Sahibi: herkes</option>${owners.map(o => `<option>${esc(o)}</option>`).join('')}</select></div><div id="kmt"></div>`;
  [['#kmf', 'f'], ['#kms', 'st'], ['#kmp', 'p'], ['#kmo', 'o']].forEach(([sel, k]) => { q(sel).value = F[k]; q(sel).onchange = e => { F[k] = e.target.value; draw(); }; });
  draw();
}
function kysDocsRows(K){
  const ql = kysQ.toLocaleLowerCase('tr'), list = K.ITEMS.filter(i => !ql || [i.no, i.code, i.title, i._m.title, i.owner, kType(i)].join(' ').toLocaleLowerCase('tr').includes(ql));
  return list.map(i => `<tr style="cursor:default"><td><a href="#/kalite/i/${esc(i.code)}"><code>${esc(i.no || i.code)}</code></a></td><td>${kKind(i.kind)} <span class="sub">${esc(i.docType || '')}</span></td><td>${esc(i.title)}</td><td>${esc(i.rev || '00')}</td><td>${esc(kDate(K, i))}</td><td>${esc(i.owner)}</td><td><a href="#/kalite/m/${esc(i._m.id)}">${i._m._no} · ${esc(i._m.title)}</a></td></tr>`).join('') || '<tr><td colspan="7" class="empty">Sonuç yok</td></tr>';
}
const kysDocs = K => `<h1>Doküman ana listesi</h1><p class="lede">Kalite yönetim sistemindeki tüm kontrollü dokümanlar, formlar, kayıtlar ve raporlar. Projelerin kendi belgeleri proje sayfalarındadır.</p>
  <div class="toolbar noprint"><input type="search" id="kdq" value="${esc(kysQ)}" placeholder="Ara: kod, ad, süreç, sahibi…"><button class="btn sm" data-print="1">Yazdır</button></div>
  <div class="tablewrap"><table><thead><tr>${['Doküman no', 'Tür', 'Doküman adı', 'Rev', 'Yayın tarihi', 'Sahibi', 'Süreç'].map(c => `<th class="nosort">${c}</th>`).join('')}</tr></thead><tbody id="kdtb">${kysDocsRows(K)}</tbody></table></div>`;

// ---- Projeler
const kysProjects = K => `<div class="crumbs"><a href="#/kalite">Kalite Yönetim Sistemi</a> / Projeler</div>
  <div class="pagehead"><div><h1>Projeler</h1><p class="lede">Her proje kendi kalite dosyasıyla yürütülür: proje planı, zaman çizelgesi, risk kaydı, gereksinim ve tasarım kayıtları, konfigürasyon, tedarik, güvenilirlik ve uygunsuzluklar. Projeye özel belgeler şablon numarası ve proje koduyla numaralanır (ACR-PL-PY-01-<b>PROJE</b>).</p></div><a class="btn primary noprint" href="#/kalite/proje/yeni">Yeni proje</a></div>
  ${K.P.length ? `<div class="cards">${K.P.map(p => `<a class="card" href="#/kalite/proje/${p.id}"><div><code class="small">${esc(p.code)}</code> <span class="pill ${p.status === 'aktif' ? 'p-green' : 'p-amber'}">${KYS_PST[p.status] || ''}</span></div><div class="t">${esc(p.name)}</div><div class="m">${esc([KYS_PKIND[p.kind], p.customer, kRange(p)].filter(Boolean).join(' · '))}</div></a>`).join('')}</div>` : '<div class="empty">Henüz proje açılmadı.</div>'}`;
const kLines = (rows, n) => (rows || []).map(r => (Array.isArray(r) ? r : [r]).slice(0, n).join(' | ')).join('\n');
const kParse = (t, n) => String(t || '').split('\n').map(l => l.split('|').map(x => x.trim())).filter(r => r.some(Boolean)).map(r => { const o = r.slice(0, n - 1); o.push(r.slice(n - 1).join(' | ')); while (o.length < n) o.push(''); return o; });
function kysProjectForm(K, P){
  const v = k => esc(P ? P[k] ?? '' : ''), sel = (o, val) => Object.entries(o).map(([k, l]) => `<option value="${k}" ${val === k ? 'selected' : ''}>${l}</option>`).join('');
  return `<div class="crumbs"><a href="#/kalite">Kalite Yönetim Sistemi</a> / <a href="#/kalite/proje">Projeler</a>${P ? ` / <a href="#/kalite/proje/${P.id}">${esc(P.code)}</a>` : ''}</div>
  <h1>${P ? 'Proje bilgilerini düzenle' : 'Yeni proje'}</h1>
  <p class="lede">${P ? 'Proje kodu belge numaralarında kullanıldığı için değiştirilemez.' : `Proje açılınca kalite dosyasındaki ${Object.keys(K.PT.docs).length} projeye özel belge (proje planı, zaman çizelgesi, risk kaydı, tasarım ve konfigürasyon belgeleri…) Rev 00 olarak hazırlanır; her biri içeriği girilip yürürlüğe alındığı gün yayın tarihini alır.`}</p>
  <form id="kpf" class="fs" novalidate>
    <div class="row r4"><label class="f">Proje kodu <span class="hint">2–10 karakter, harfle başlar (A–Z, 0–9); belge numarasına eklenir</span><input name="code" maxlength="10" value="${v('code')}" ${P ? 'readonly class="calc"' : ''} style="text-transform:uppercase"></label>
      <label class="f" style="grid-column:span 2">Proje adı<input name="name" maxlength="200" value="${v('name')}"></label><label class="f">Kısa ad<input name="tag" maxlength="40" value="${v('tag')}"></label></div>
    <div class="row r4"><label class="f">Tür<select name="kind">${sel(KYS_PKIND, P ? P.kind : 'musteri')}</select></label><label class="f" style="grid-column:span 2">Müşteri / destekleyen kurum<input name="customer" maxlength="200" value="${v('customer')}"></label><label class="f">Durum<select name="status">${sel(KYS_PST, P ? P.status : 'aktif')}</select></label></div>
    <div class="row r4"><label class="f">Başlangıç<input type="date" name="start_date" value="${v('start_date')}"></label><label class="f">Bitiş<input type="date" name="end_date" value="${v('end_date')}"></label><label class="f">Proje yöneticisi<input name="manager" maxlength="120" value="${v('manager')}"></label><label class="f">Kalite sorumlusu <span class="hint">formlarda kalite imzasına yazılır</span><input name="quality_lead" maxlength="120" value="${v('quality_lead')}"></label></div>
    <label class="f">Tek satır tanım<input name="short" maxlength="300" value="${v('short')}"></label>
    <label class="f">Özet<textarea name="summary" rows="4" maxlength="4000">${v('summary')}</textarea></label>
    <label class="f">Proje kimliği <span class="hint">her satır: başlık | değer</span><textarea name="facts" rows="6">${esc(kLines(P && P.facts, 2))}</textarea></label>
    <label class="f">Kabul ölçütleri / testler <span class="hint">her satır: no | ölçüt ya da test | hedef değer ya da doğrulanan gereksinim</span><textarea name="tests" rows="5">${esc(kLines(P && P.tests, 3))}</textarea></label>
    <p><button class="btn primary">${P ? 'Kaydet' : 'Projeyi aç'}</button> <a class="btn" href="${P ? '#/kalite/proje/' + P.id : '#/kalite/proje'}">Vazgeç</a></p></form>`;
}
function kysProjectFormBind(K, P){
  const f = q('#kpf'); f.onsubmit = e => { e.preventDefault(); return busy(e, async () => { const g = k => f.elements[k].value.trim();
    const o = { name:g('name'), tag:g('tag') || null, kind:g('kind'), customer:g('customer') || null, status:g('status'), start_date:g('start_date') || null, end_date:g('end_date') || null,
      manager:g('manager') || null, quality_lead:g('quality_lead') || null, short:g('short') || null, summary:g('summary') || null, facts:kParse(g('facts'), 2), tests:kParse(g('tests'), 3) };
    if (o.name.length < 3) return fErr(f.elements.name, 'Proje adını girin');
    if (o.start_date && o.end_date && o.end_date < o.start_date) return fErr(f.elements.end_date, 'Bitiş başlangıçtan önce olamaz');
    let id = P && P.id;
    if (P) { const r = await sb.from('kys_projects').update(o).eq('id', P.id).select('id'); if (r.error || !r.data || !r.data.length) return toast(r.error ? dbErr(r.error) : 'Kaydedilemedi', true); }
    else { const code = g('code').toLocaleUpperCase('en'); if (!/^[A-Z][A-Z0-9]{1,9}$/.test(code)) return fErr(f.elements.code, 'Proje kodu 2–10 karakter olmalı: harfle başlar, yalnız A–Z ve 0–9');
      if (K.P.some(p => p.code === code)) return fErr(f.elements.code, 'Bu proje kodu kullanılıyor');
      const docs = Object.entries(K.PT.docs).filter(([c]) => K.BY[c]).map(([c, d]) => ({ code:c, label:d.title, sections:(d.sections || []).map(h => ({ h, p:'' })) }));
      const r = await sb.rpc('kys_project_open', { p:{ ...o, code }, docs }); if (r.error) return toast(dbErr(r.error), true); id = r.data;
      if (o.quality_lead) await sb.from('kys_projects').update({ quality_lead:o.quality_lead }).eq('id', id); }
    S.kysPN = null; await kysLoad(true); toast(P ? 'Kaydedildi' : 'Proje açıldı'); location.hash = '#/kalite/proje/' + id; }); };
}
async function kysProject(K, P){
  const [{ data:D }, { data:N }, { data:FR }] = await Promise.all([sb.from('kys_records').select('id,code,record_no,label,data').eq('project_id', P.id).eq('kind', 'doc'),
    sb.from('ncr').select('id,no,title,status,opened_at').eq('project_id', P.id).order('id', { ascending:false }),
    sb.from('kys_records').select('id,code,record_no,label,status,updated_at').eq('project_id', P.id).eq('kind', 'form').order('id', { ascending:false })]);
  const own = kOwn(K, P), DI = Object.fromEntries((D || []).map(d => [d.code, d])), inChain = new Set(K.PT.chain.flatMap(c => c[1]));
  const link = c => { const it = K.BY[c]; if (!it) return ''; const d = DI[c];
    if (kInst(K, P, c)) return `<a href="${kHref(c, P)}">${esc(d ? d.record_no : c + '-' + P.code)}</a> <span class="sub">${d ? `Rev ${esc(d.data.rev)}${d.data.state === 'yururlukte' ? '' : ' · taslak'}` : 'açılmadı'}</span>`;
    return `<a href="${kHref(c, P)}">${esc(own && it.pk === P.code && it.no ? it.no : c)}</a>`; };
  const facts = [['Proje kodu', P.code], ['Tür', KYS_PKIND[P.kind]], ['Müşteri / kurum', P.customer], ['Proje yöneticisi', P.manager], ['Kalite sorumlusu', P.quality_lead], ['Süre', kRange(P)], ['Durum', KYS_PST[P.status]]].filter(r => r[1]).concat(P.facts || []);
  const rest = own ? K.ITEMS.filter(i => i.pk === P.code && !inChain.has(i.code)) : [];
  return `<div class="crumbs"><a href="#/kalite">Kalite Yönetim Sistemi</a> / <a href="#/kalite/proje">Projeler</a> / ${esc(P.code)}</div>
  <div class="pagehead"><div><h1>${esc(P.name)}</h1><p class="lede">${esc(P.summary || P.short || '')}</p></div><div class="noprint" style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn" href="#/kalite/proje/${P.id}/duzenle">Düzenle</a><a class="btn" href="${kHref(KD, P)}">Yeni giriş kontrol formu</a><a class="btn" href="#/uygunsuzluk-yeni/proje-${P.id}">Uygunsuzluk aç</a></div></div>
  <div class="grid g2"><div class="panel"><h3>Proje kimliği</h3><div class="tablewrap" style="border:0"><table>${facts.map(([k, v]) => `<tr><td class="sub" style="width:40%">${esc(k)}</td><td>${kSafe(v)}</td></tr>`).join('')}</table></div></div>
  <div class="panel"><h3>Projeye ait kalite dosyaları</h3><div class="flow" style="flex-direction:column;align-items:stretch">${K.PT.chain.map(([t, c]) => { const l = c.map(link).filter(Boolean); return l.length ? `<span>${esc(t)}<br>${l.join(' · ')}</span>` : ''; }).join('')}</div></div></div>
  ${(P.tests || []).length ? `<h2>Kabul ölçütleri ve testler</h2><div class="tablewrap"><table><thead><tr><th class="nosort">No</th><th class="nosort">Ölçüt / test</th><th class="nosort">Hedef / doğrulanan gereksinim</th></tr></thead><tbody>${P.tests.map(t => `<tr><td><b>${esc(t[0])}</b></td><td>${esc(t[1])}</td><td class="sub">${esc(t[2])}</td></tr>`).join('')}</tbody></table></div>` : ''}
  <h2>Form kayıtları <span class="tcount">${(FR || []).length}</span></h2>${(FR || []).length ? `<div class="tablewrap"><table><tbody>${FR.map(r => { const it = K.BY[r.code]; return `<tr style="cursor:default"><td class="mono" style="white-space:nowrap"><a href="${kHref(r.code, P)}?r=${r.id}">${esc(r.record_no || r.code)}</a></td><td>${esc(it ? it.title : r.code)}</td><td>${esc(r.label || '')}</td><td>${esc(r.status || '')}</td><td class="sub">${fmtD((r.updated_at || '').slice(0, 10))}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="note">Bu projede doldurulmuş form yok.</p>'}
  <h2>Uygunsuzluklar <span class="tcount">${(N || []).length}</span></h2>${(N || []).length ? `<div class="tablewrap"><table><tbody>${N.map(n => `<tr style="cursor:default"><td class="mono" style="white-space:nowrap"><a href="#/uygunsuzluk/${n.id}">${esc(n.no)}</a></td><td>${fmtD(n.opened_at)}</td><td>${esc(n.title)}</td><td>${ncrPill(n.status)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Bu projede uygunsuzluk kaydı yok.</p>'}
  ${rest.length ? `<h2>Projeye ait diğer dokümanlar (${rest.length})</h2><div class="cards">${rest.map(i => kCard(K, i, P)).join('')}</div>` : ''}`;
}

// ---- Belge görünümü (genel ya da proje bağlamında)
// tablo satırı: kysForm ve "+ Satır ekle" ortak kullanır
function kysTr(k, cols, calc, r, ri, ad, E, pad, p){
  return `<tr>${cols.map((c, j) => { const cv = String(kBlank(r[j]) ?? '');
    return `<td>${j === 0 && !ad && cv.trim() ? kSafe(kVars(cv, p)) : (calc.some(x => x.col === j) ? `<input type="text" value="${esc(E ? cv : '')}" aria-label="${esc(c)}" data-c="${j}" data-k="${k}:${ri}:${j}" readonly tabindex="-1" class="calc">`
      : `<textarea rows="1" class="ag" aria-label="${esc(c)}" data-c="${j}" data-k="${k}:${ri}:${j}">${esc(E ? cv : '')}</textarea>`)}</td>`; }).join('')}${ad ? '<td class="noprint"><button type="button" class="btn sm krdel" title="Satırı sil" aria-label="Satırı sil">×</button></td>' : pad ? '<td class="noprint"></td>' : ''}</tr>`;
}
// satır ekle/sil: anahtarlar 0..n-1 kalsın (kayıtta boşluk olmasın)
function kysReidx(w){ qa('tbody tr', w).forEach((tr, ri) => qa('[data-c]', tr).forEach(x => { x.dataset.k = `${w.dataset.fk}:${ri}:${x.dataset.c}`; })); }
function kysAddRow(w){ const cols = JSON.parse(w.dataset.cols || '[]'), calc = JSON.parse(w.dataset.calc || '[]'), tb = w.querySelector('tbody');
  tb.insertAdjacentHTML('beforeend', kysTr(esc(w.dataset.fk), cols, calc, [], tb.children.length, true, false)); kysReidx(w); const t = tb.lastElementChild.querySelector('textarea'); t && t.focus(); }
// kayıt açılırken satır sayısı kayıttakine eşitlenir (silinmiş varsayılan satırlar geri gelmesin)
function kysFitRows(sheet, v){ qa('.ftable[data-add]', sheet).forEach(w => { const pre = w.dataset.fk + ':'; let n = 0;
  Object.keys(v).forEach(key => { const m = key.startsWith(pre) && /^(\d+):\d+$/.exec(key.slice(pre.length)); if (m) n = Math.max(n, +m[1] + 1); });
  if (!n) return; const tb = w.querySelector('tbody'), fx = +w.dataset.fixed || 0; while (tb.children.length < n) kysAddRow(w); while (tb.children.length > Math.max(n, fx)) tb.lastElementChild.remove(); kysReidx(w); }); }
function kysForm(K, it, P){
  const E = kysMode === 'proj' && it.pk && (!P || P.code === it.pk), dp = P || kPjCode(K, it.pk); let n = 0;
  const V = s => kVars(s, dp), today0 = kysMode === 'bos' && it.pk ? '' : today();   // boş form çıktısında tarih / kalite sorumlusu doldurulmaz
  // fixed: alanın değeri belgenin kendi içeriğidir (ör. iç tetkik programı); proje bağlamı olmadan da dolu gelir
  const fld = (gk, f) => { const id = 'kf' + (n++), k = esc(gk + ':' + f.l), raw = E || f.fixed ? f.v ?? '' : '', v = Array.isArray(raw) ? raw : kBlank(raw), w = f.w || (['textarea', 'table'].includes(f.t) ? 3 : 1), cls = w === 3 ? 'w3' : w === 2 ? 'w2' : '';
    const vs = Array.isArray(v) ? v : [v]; let ctl;
    if (f.proj) ctl = `<select id="${id}" data-k="${k}" data-proj="1"><option value="">Şirket geneli</option>${K.P.map(p => `<option value="${p.id}" ${dp && dp.id === p.id ? 'selected' : ''}>${esc(p.code + ' · ' + kPName(p))}</option>`).join('')}</select>`;
    else if (f.sup) ctl = `<select id="${id}" data-k="${k}" data-sup="1"><option value=""></option>${v ? `<option selected>${esc(v)}</option>` : ''}</select>`;
    else if (f.t === 'select') ctl = `<select id="${id}" data-k="${k}"><option value=""></option>${(f.o || []).map(o => `<option value="${esc(o)}" ${vs.includes(o) ? 'selected' : ''}>${esc(V(o))}</option>`).join('')}</select>`;
    else if (f.t === 'radio' || f.t === 'checks') ctl = `<div class="opts">${(f.o || []).map(o => `<label><input type="${f.t === 'radio' ? 'radio' : 'checkbox'}" name="${id}" data-k="${k}:${esc(o)}" ${vs.includes(o) ? 'checked' : ''}> ${esc(V(o))}</label>`).join('')}</div>`;
    else if (f.t === 'textarea') ctl = `<textarea id="${id}" data-k="${k}">${esc(v)}</textarea>`;
    else if (f.t === 'table') { const rows = f.rows || [], cols = f.columns || [], calc = f.calc || [], ad = !!f.addRows || !!f.extra, blank = () => cols.map(() => '');
      // addRows: tüm hücreler (ilk sütun dahil) düzenlenir; proje bağlamı yoksa varsayılan satırlar boş gelir. extra: belgedeki satırlar sabit kalır, altına satır eklenir
      const rs = rows.length && !(f.addRows && !E) ? rows : [blank(), blank(), blank()];
      ctl = `<div class="tablewrap ftable" data-calc="${esc(JSON.stringify(calc))}" data-mtbf="${f.mtbf ? +f.mtbf.col || 0 : ''}"${f.karne ? ' data-karne="1"' : ''} ${ad ? `data-add="1" data-fk="${k}" data-cols="${esc(JSON.stringify(cols))}"` : ''}${f.extra ? ` data-fixed="${rs.length}"` : ''}><table><thead><tr>${cols.map(c => `<th class="nosort">${esc(V(c))}</th>`).join('')}${ad ? '<th class="nosort noprint"></th>' : ''}</tr></thead><tbody>${rs.map((r, ri) => kysTr(k, cols, calc, r, ri, !f.extra && ad, E || !!f.fixed, !!f.extra, dp)).join('')}</tbody></table>${ad ? '<p class="noprint" style="margin:6px 0 0"><button type="button" class="btn sm kradd">+ Satır ekle</button></p>' : ''}${f.karne ? '<p class="noprint" style="margin:6px 0 0"><button type="button" class="btn sm kkarne">ERP\'den doldur (son 12 ay)</button> <span class="hint">seçili tedarikçinin teslim, giriş kontrolü ve uygunsuzluk verisi "Ölçüm / not" sütununa yazılır; puanı değerlendiren verir</span></p>' : ''}${f.mtbf ? '<p class="small mtbf-out" style="margin:6px 0 0"></p>' : ''}</div>`; }
    else { const hd = f.l === 'Tarih' && gk === 'h', rq = f.req ? ' data-req="1"' : '';
      ctl = f.ro ? `<input id="${id}" type="text" readonly placeholder="kaydedince verilir" class="calc krno">`
        : f.t === 'date' ? `<input id="${id}" type="date" data-k="${k}" value="${esc(kDateIn(v) || (hd ? today0 : ''))}"${!v && hd ? ' data-auto="1"' : ''}${rq}${f.due ? ' data-due="1"' : ''}>`
        : w === 3 ? `<textarea id="${id}" rows="1" class="ag" data-k="${k}"${rq}>${esc(v)}</textarea>` : `<input id="${id}" type="text" data-k="${k}" value="${esc(v)}"${rq}${f.ci ? ' list="kcil" autocomplete="off"' : ''}>${f.ci ? '<datalist id="kcil"></datalist>' : ''}`; }
    return `<label class="${cls}" ${['radio', 'checks', 'table'].includes(f.t) ? 'role="group"' : `for="${id}"`}>${esc(V(f.dl || f.l))}${f.req ? '<span class="req" title="Zorunlu alan"> *</span>' : ''}${f.hint && !/^\s*\[/.test(f.hint) ? ` <span class="hint">${esc(V(f.hint))}</span>` : ''}${f.note ? `<span class="small" style="display:block;font-weight:400">${kSafe(V(f.note))}</span>` : ''}${ctl}</label>`; };
  const signs = it.signoffs || ['Hazırlayan', 'Kontrol eden', 'Onaylayan'];
  // imza tarihleri ve başlıktaki tarih yeni formda bugünle gelir (değiştirilebilir); kalite imzasına projenin kalite sorumlusu yazılır
  const hdr = KYS_HDR.map(f => it.hdrLabels && it.hdrLabels[f.l] ? { ...f, dl:it.hdrLabels[f.l] } : f), ql = today0 && dp && dp.quality_lead;
  return (it.header ? [{ h:'Kayıt bilgileri', fields:hdr, k:'h' }] : []).concat(it.groups || []).map((g, gi) => `<fieldset><legend>${esc(V(g.h || ''))}</legend>${g.note ? `<p class="small" style="margin:0 0 8px">${kSafe(V(g.note))}</p>` : ''}<div class="fgrid">${(g.fields || []).map(f => fld(g.k || g.h || 'g' + gi, f)).join('')}</div></fieldset>`).join('')
    + (signs.length ? `<div class="signs">${signs.map(s => { const qn = ql && /kalite/i.test(s) ? ql : ''; return `<div>${esc(V(s))}<input type="text" data-k="${esc('s:' + s + ':ad')}" placeholder="Ad Soyad" aria-label="${esc(V(s))} ad soyad" value="${esc(qn)}"${qn ? ' data-auto="1"' : ''}><input type="date" data-k="${esc('s:' + s + ':tarih')}" aria-label="${esc(V(s))} tarih" value="${today0}"${today0 ? ' data-auto="1"' : ''}><span>İmza</span></div>`; }).join('')}</div>` : '')
    + (it.header ? '<div id="klog"></div>' : '');
}
const kysReport = (K, it) => `${it.period ? `<p class="small">Periyot: <b style="color:var(--ink)">${esc(it.period)}</b> · Dönem: ______________</p>` : ''}${(it.kpis || []).length ? `<div class="tablewrap" style="margin-bottom:12px"><table><thead><tr><th class="nosort">Gösterge</th><th class="nosort" style="width:22%">Dönem değeri</th><th class="nosort" style="width:22%">Hedef</th></tr></thead><tbody>${it.kpis.map(k => `<tr><td>${esc(k.l)}</td><td>${kSafe(k.v)}</td><td>${kSafe(k.target || '')}</td></tr>`).join('')}</tbody></table></div>` : ''}${kSecs(it.sections)}${kTables(K, it)}`;
const kSib = (it, P) => { const sib = it._m.items, ix = sib.indexOf(it); return `${ix > 0 ? `<a class="btn sm" href="${kHref(sib[ix - 1].code, P)}">← ${esc(sib[ix - 1].code)}</a>` : ''}${ix < sib.length - 1 ? `<a class="btn sm" href="${kHref(sib[ix + 1].code, P)}">${esc(sib[ix + 1].code)} →</a>` : ''}`; };
const kCrumb = (it, P) => P ? `<a href="#/kalite">Kalite Yönetim Sistemi</a> / <a href="#/kalite/proje">Projeler</a> / <a href="#/kalite/proje/${P.id}">${esc(P.code)}</a> / ${esc(it.code)}`
  : `<a href="#/kalite">Kalite Yönetim Sistemi</a> / <a href="#/kalite/m/${esc(it._m.id)}">${esc(it._m.title)}</a> / ${esc(it.code)}`;
function kysItem(K, code, P){
  const it = K.BY[code]; if (!it) return '<h1>Belge bulunamadı</h1><p><a href="#/kalite/belgeler">Doküman listesine dön</a></p>';
  const live = !!KYS_LIVE[it.code], own = !P || it.pk === P.code, pp = P || kPjCode(K, it.pk), rows = it.kind === 'register' && !!KYS_ROWS_LIVE[it.code] && !P;
  const head = kHead(K, it, { title:it.title, proj:it.pk ? kPName(pp) : P ? kPName(P) : '', no:it.no || it.code, rev:it.rev || '00', date:kDate(K, it) });
  const src = kRefs(it.source);
  // başka projenin bağlamında içerikteki proje satırları gösterilmez; yalnız o projeye eklenen kayıtlar
  const body = it.kind === 'doc' ? kSecs(it.sections) + kTables(K, it) + kHist(K, it) : it.kind === 'form' ? kysForm(K, it, P)
    : it.kind === 'register' ? (own ? `${it.note ? `<p class="small" style="color:var(--ink)">${kSafe(it.note)}</p>` : ''}${rows ? '<div id="krisk"></div>' : kTbl(K, it.columns, it.rows, true)}${src}` : '') : kysReport(K, it) + src + kHist(K, it);
  const ext = extOnly(), frm = it.kind === 'form' && !live && !ext && !(it.projectOnly && !P);
  return `<div class="crumbs noprint">${kCrumb(it, P)}</div>${kLive(it)}${it.projectOnly && !P && !ext ? `<p class="banner info noprint">Bu form projeye özeldir; proje sayfasından doldurulur: ${K.P.filter(p => p.status === 'aktif').map(p => `<a href="${kHref(it.code, p)}">${esc(p.code)} · ${esc(kPName(p))}</a>`).join(' · ') || 'aktif proje yok'}</p>` : ''}
  <div class="toolbar noprint"><button class="btn primary" data-print="1">Yazdır / PDF</button>${it.kind === 'form' && it.pk && own ? `<div class="seg" id="kfm"><button data-v="proj" class="${kysMode === 'proj' ? 'on' : ''}">Proje bilgileriyle</button><button data-v="bos" class="${kysMode === 'bos' ? 'on' : ''}">Boş form</button></div>` : ''}
  <span style="flex:1"></span>${kSib(it, P)}</div>
  <div class="sheet${(it.columns || []).length > 8 ? ' wide' : ''}${kProc(it) ? ' proc' : ''}" id="ksheet">${head}${kProc(it) ? `<div class="pbody">${body}</div>` : body}<p class="small" style="margin-top:18px">${esc(K.META.footer || '')}</p></div>
  ${it.kind === 'form' || it.kind === 'register' ? `<div class="panel noprint mt kys-hist">${kHist(K, it)}</div>` : ''}
  ${frm ? '<div class="savebar noprint"><span class="sub" id="kcur"></span><button class="btn" id="kclear">Yeni kayıt</button><button class="btn primary" id="ksave">Kaydet</button></div>' : ''}${frm || (it.kind === 'register' && !live && !rows && !ext) ? '<div class="noprint" id="krecs"></div>' : ''}`;
}
// projenin kendi belgesi (kys_records 'doc'): taslakta düzenlenir, yürürlüğe alınınca değişmez; değişiklik yeni revizyonla
function kysInst(K, P, code, d){
  const it = K.BY[code], T = K.PT.docs[code], st = d && d.data.state, ed = st === 'taslak', secs = d ? d.data.sections || [] : [];
  const head = kHead(K, it, { title:T.title, proj:P.name, no:d ? d.record_no : code + '-' + P.code, rev:d ? d.data.rev : '00', date:st === 'yururlukte' ? d.data.date : 'yürürlüğe alınmadı' });
  const body = !d ? '<p class="note">Bu belge projede henüz açılmadı.</p>'
    : (T.sections ? secs.map((s, i) => `<div class="sec"><h3>${esc(s.h)}</h3>${ed ? `<textarea data-sec="${i}" rows="4" style="width:100%">${esc(s.p || '')}</textarea>` : `<div class="p">${kText(s.p) || '<span class="sub">—</span>'}</div>`}</div>`).join('') : '')
      + `<div class="sec khist"><h3>Revizyon geçmişi</h3>${(d.data.history || []).length ? kTblRaw(['Rev', 'Tarih', 'Açıklama'], d.data.history.slice().reverse()) : '<p class="small">Belge henüz yürürlüğe alınmadı.</p>'}</div>`;
  const tb = !d ? '<button class="btn primary" id="kiopen">Belgeyi aç</button>' : ed ? `${T.sections ? '<button class="btn" id="kisave">Kaydet</button>' : ''}<button class="btn primary" id="kipub">Yürürlüğe al</button><span class="sub">Taslak · Rev ${esc(d.data.rev)}${d.data.rev_note ? ' · ' + esc(d.data.rev_note) : ''}</span>`
    : `<input id="kinote" type="text" maxlength="300" placeholder="Revizyon nedeni" style="max-width:280px"><button class="btn" id="kirev">Yeni revizyon aç</button>`;
  return `<div class="crumbs noprint">${kCrumb(it, P)}</div>
  <div class="toolbar noprint"><button class="btn" data-print="1">Yazdır / PDF</button>${tb}<span style="flex:1"></span>${kSib(it, P)}</div>
  <div class="sheet" id="ksheet">${head}${body}<p class="small" style="margin-top:18px">${esc(K.META.footer || '')}</p></div>${T.columns && d ? '<div class="noprint" id="krecs"></div>' : ''}`;
}
function kysInstBind(K, P, code, d){
  const T = K.PT.docs[code], again = () => viewKys(), secs = () => (d.data.sections || []).map((s, i) => ({ h:s.h, p:(q(`[data-sec="${i}"]`) || {}).value ?? s.p ?? '' }));
  const upd = async o => { const r = await sb.from('kys_records').update({ data:o }).eq('id', d.id).select('id'); if (r.error || !r.data || !r.data.length) { toast(r.error ? dbErr(r.error) : 'Kaydedilemedi', true); return false; } return true; };
  q('#kiopen') && (q('#kiopen').onclick = e => busy(e.currentTarget, async () => { const r = await sb.from('kys_records').insert({ code, kind:'doc', project_id:P.id, label:T.title, data:{ sections:(T.sections || []).map(h => ({ h, p:'' })) } });
    if (r.error) return toast(dbErr(r.error), true); again(); }));
  q('#kisave') && (q('#kisave').onclick = e => busy(e.currentTarget, async () => { if (await upd({ state:'taslak', sections:secs() })) toast('Kaydedildi'); }));
  q('#kipub') && (q('#kipub').onclick = e => { const b = e.currentTarget, empty = secs().filter(x => !String(x.p).trim()).map(x => x.h);
    if (empty.length) { if (b.dataset.warned !== '1') { b.dataset.warned = '1'; b.textContent = 'Yine de yürürlüğe al'; q('#kipubwarn') && q('#kipubwarn').remove();
        q('.toolbar').insertAdjacentHTML('afterend', `<p class="banner noprint" id="kipubwarn">Şu bölümler boş: ${esc(empty.join(', '))}. Yine de yürürlüğe alınsın mı?</p>`); return; } }
    else if (!confirmTwice(b, 'Bugünün tarihiyle yürürlüğe alınsın mı? Tekrar bas')) return;
    return busy(e.currentTarget, async () => { if (await upd({ state:'yururlukte', sections:secs() })) { toast('Yürürlüğe alındı'); again(); } }); });
  q('#kirev') && (q('#kirev').onclick = e => { const note = q('#kinote').value.trim(); if (!note) return toast('Revizyon nedenini yazın', true);
    return busy(e.currentTarget, async () => { if (await upd({ state:'taslak', rev_note:note, sections:d.data.sections })) { toast('Yeni revizyon açıldı'); again(); } }); });
  if (T.columns && d) kysRows(K, code, T.columns, P);
}
function kysRows(K, code, cols, P){
  const box = q('#krecs'), who = r => `${esc(r.updated_by_name || r.created_by_name || '')} · ${fmtDT(r.updated_at)}`;
  const list = async () => { let qq = sb.from('kys_records').select('*').eq('code', code).eq('kind', 'row'); qq = P ? qq.eq('project_id', P.id) : qq.is('project_id', null);
    const { data, error } = await qq.order('id'), R = data || [];
    box.innerHTML = `<h2>${P ? 'Kayıtlar' : 'Eklenen kayıtlar'} <span class="tcount">${R.length}</span></h2>${error ? `<div class="empty">${esc(dbErr(error))}</div>` : R.length ? `<div class="tablewrap"><table><thead><tr>${cols.map(c => `<th class="nosort">${esc(c)}</th>`).join('')}<th class="nosort">Ekleyen</th><th class="nosort"></th></tr></thead><tbody>${R.map(r => `<tr style="cursor:default" data-r="${r.id}">${cols.map((c, j) => `<td>${esc(((r.data || {}).row || [])[j] ?? '')}</td>`).join('')}<td class="sub">${who(r)}${r.cancelled_at ? `<div class="amber-txt">İptal: ${esc(r.cancel_reason || '')}</div>` : ''}</td><td>${r.cancelled_at ? '' : '<button type="button" class="btn sm kcan">İptal et</button> '}${can('admin') ? '<button type="button" class="btn sm kdel">Sil</button>' : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <section class="panel mt"><h2>Satır ekle</h2>${P ? '' : '<p class="note" style="margin-top:0">Belgedeki satırlar yayınlanan revizyona aittir; yeni kayıtlar buraya eklenir.</p>'}<form id="kraf" class="fs plain" novalidate><div class="row r4">${cols.map((c, j) => `<label class="f">${esc(c)}<input type="text" data-j="${j}" maxlength="500"></label>`).join('')}</div><p><button class="btn primary">Ekle</button></p></form></section>`;
    if (code === 'ACR-LS-RK-02' && R.length && can('kalite', 'admin', 'sales', 'orders')) { const dd = await sb.from('kys_row_deals').select('row_id,deal_id').in('row_id', R.map(r => r.id));
      (dd.data || []).forEach(x => { const dl = S.deals.find(y => y.id === x.deal_id), tr = q(`tr[data-r="${x.row_id}"] td`, box); if (dl && tr) tr.insertAdjacentHTML('beforeend', `<div class="sub">Sipariş: <a href="#/kayit/${dl.id}">${esc(refNo(dl))}</a> ${esc(custName(dl))}</div>`); }); }
    qa('.kcan', box).forEach(b => b.onclick = () => qCancel(b, 'kys_records', +b.closest('tr').dataset.r, list));
    qa('.kdel', box).forEach(b => b.onclick = async () => { if (!confirmTwice(b, 'Emin misin?')) return; const { error } = await sb.from('kys_records').delete().eq('id', +b.closest('tr').dataset.r); if (error) return toast(dbErr(error), true); toast('Silindi'); list(); });
    q('#kraf').onsubmit = e => { e.preventDefault(); return busy(e, async () => { const row = qa('[data-j]', e.target).map(x => x.value.trim()); if (!row.some(Boolean)) return toast('En az bir alan doldurun', true);
      const { error } = await sb.from('kys_records').insert({ code, kind:'row', project_id:P ? P.id : null, label:row.filter(Boolean).slice(0, 2).join(' · ').slice(0, 200), data:{ row } }); if (error) return toast(dbErr(error), true); toast('Eklendi'); list(); }); }; };
  list();
}
// Kurumsal risk kaydı canlı tutulur: satırlar kys_records 'row' (data = { row:[13 sütun], opened, closed }); siparişlerle bağ kys_row_deals (çoka-çok)
const RK_ST = ['Açık', 'İzlemede', 'Kapandı', 'İptal', 'Gerçekleşti'], RK_OPEN = ['Açık', 'İzlemede'], RK_LV = ['Düşük', 'Orta', 'Yüksek', 'Kritik'];
const rkLv = p => p >= 16 ? 'Kritik' : p >= 10 ? 'Yüksek' : p >= 5 ? 'Orta' : 'Düşük';           // ACR-PR-RK-01 Tablo 3
const rkAge = (a, b) => { if (!a) return '—'; b = b || today(); const x = new Date(a + 'T00:00:00'), y = new Date(b + 'T00:00:00'), m = (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth() - (y.getDate() < x.getDate() ? 1 : 0);
  if (m < 1) { const n = days(a, b); return n < 1 ? 'bugün' : n + ' gün'; } const yr = Math.floor(m / 12), mo = m % 12; return [yr && yr + ' yıl', mo && mo + ' ay'].filter(Boolean).join(' '); };
const rkNext = (R, tur) => { const pre = tur === 'Fırsat' ? 'FR-K-' : 'RK-K-'; return pre + String(1 + Math.max(0, ...R.map(r => (r.data.row || [])[0] || '').filter(n => n.startsWith(pre)).map(n => parseInt(n.slice(5), 10) || 0))).padStart(2, '0'); };
const rkG = r => { const w = r.data.row || [], o = +w[3], e = +w[4], p = o && e ? o * e : +w[5] || 0; return { w, p, lv:p ? rkLv(p) : w[6] || '', st:w[11] || 'Açık' }; };
async function kysRisk(K, it){
  const box = q('#krisk'), code = it.code, ed = canQ(), lk = can('kalite', 'admin', 'sales', 'orders'), F = { st:'act', t:'', lv:'', s:'' }; let R = [], D = {}, mode = null, err = '', legacy = false;
  const dl = id => (D[id] || []).map(i => S.deals.find(d => d.id === i)).filter(Boolean), tr = s => String(s).toLocaleLowerCase('tr');
  const vis = () => R.filter(r => { const { w, lv, st } = rkG(r); return (F.st === 'all' || (F.st === 'act' ? RK_OPEN.includes(st) : st === F.st)) && (!F.t || w[1] === F.t) && (!F.lv || lv === F.lv) && (!F.s || tr(w.join(' ') + ' ' + dl(r.id).map(refNo).join(' ')).includes(tr(F.s))); });
  const ld = async () => {
    const [a, b] = await Promise.all([sb.from('kys_records').select('*').eq('code', code).eq('kind', 'row').is('project_id', null).order('id'), sb.from('kys_row_deals').select('row_id,deal_id')]);
    err = a.error ? dbErr(a.error) : ''; R = a.data || []; D = {}; (b.data || []).forEach(x => (D[x.row_id] = D[x.row_id] || []).push(x.deal_id));
    legacy = !R.length && !a.error; if (legacy) R = (it.rows || []).map(row => ({ id:null, data:{ row, opened:null, closed:null } }));   // henüz aktarılmadıysa yayınlanan satırlar
    draw(); };
  const drawT = () => { const V = vis(); q('#rkn').textContent = V.length + ' / ' + R.length;
    q('#rkt').innerHTML = `<table class="rkt"><thead><tr>${['No', 'Tür', 'Tanım', 'O', 'E/F', 'Puan', 'Seviye', 'Önlem', 'Gerçekleşirse aksiyon', 'Sahip', 'Hedef tarih', 'Durum', 'Açık süre', 'Siparişler'].map(c => `<th class="nosort">${c}</th>`).join('')}<th class="nosort noprint"></th></tr></thead><tbody>${V.map(r => {
      const { w, p, lv, st } = rkG(r), od = RK_OPEN.includes(st) && /^\d{4}-\d\d-\d\d$/.test(w[10] || '') && w[10] < today(), d = r.data;
      return `<tr style="cursor:default" data-r="${r.id}"${od ? ' class="rk-late"' : ''}><td class="nw">${esc(w[0])}</td><td>${esc(w[1])}</td><td>${esc(w[2])}${w[12] ? `<div class="sub">${esc(w[12])}</div>` : ''}</td><td>${esc(w[3])}</td><td>${esc(w[4])}</td><td>${p || ''}</td><td>${esc(lv)}</td><td>${esc(w[7])}</td><td>${esc(w[8])}</td><td>${esc(w[9])}</td>
        <td>${/^\d{4}-/.test(w[10] || '') ? fmtD(w[10]) : esc(w[10])}${od ? '<div class="sub">gecikti</div>' : ''}</td><td>${esc(st)}${st === 'İptal' && r.cancel_reason ? `<div class="sub">${esc(r.cancel_reason)}</div>` : ''}</td><td class="nw">${rkAge(d.opened, d.closed)}</td><td>${dl(r.id).map(x => `<a class="mono" href="#/kayit/${x.id}">${esc(refNo(x))}</a>`).join(', ')}</td>
        <td class="noprint nw">${r.id ? `${ed ? '<button type="button" class="btn sm" data-a="e">Düzenle</button> ' : ''}${lk ? '<button type="button" class="btn sm" data-a="l">Sipariş bağla</button> ' : ''}${ed && st !== 'İptal' ? '<button type="button" class="btn sm" data-a="can">İptal et</button> ' : ''}${can('admin') ? '<button type="button" class="btn sm" data-a="d">Sil</button>' : ''}` : ''}</td></tr>`; }).join('') || `<tr><td colspan="15" class="sub">Bu süzgeçle kayıt yok.</td></tr>`}</tbody></table>`; };
  const drawP = () => { const p = q('#rkp'); if (!mode) return (p.innerHTML = '');
    if (mode.k === 'l') { const r = mode.r, w = r.data.row, L = dl(r.id);
      p.innerHTML = `<section class="panel mt"><h2>${esc(w[0])} · bağlı siparişler</h2><p>${L.map(x => `<span class="pill p-brand">${esc(refNo(x))} · ${esc(custName(x))} <a href="#" data-un="${x.id}" aria-label="Bağı kaldır">×</a></span> `).join('') || '<span class="sub">Bağlı sipariş yok.</span>'}</p>
        <label class="f">Sipariş ara (no veya müşteri)<input type="text" id="rkls" maxlength="60" autocomplete="off"></label><div id="rklr"></div><p><button type="button" class="btn" data-a="x">Kapat</button></p></section>`;
      q('#rkls').oninput = e => { const s = tr(e.target.value.trim()), got = s ? S.deals.filter(d => !(D[r.id] || []).includes(d.id) && tr([d.order_no, d.opp_no, d.customer_name, d.description].join(' ')).includes(s)).slice(0, 8) : [];
        q('#rklr').innerHTML = got.map(d => `<div><button type="button" class="btn sm" data-add="${d.id}">Bağla</button> <span class="mono">${esc(refNo(d))}</span> ${esc(custName(d))} <span class="sub">${esc(d.description || '')}</span></div>`).join(''); };
      return; }
    const r = mode.r, w = r ? r.data.row : [], v = i => esc(w[i] ?? ''), sel = (id, o, cur) => `<select id="${id}">${o.map(x => `<option${String(cur) === String(x) ? ' selected' : ''}>${x}</option>`).join('')}</select>`;
    p.innerHTML = `<section class="panel mt"><h2>${r ? esc(w[0]) + ' düzenle' : 'Yeni risk / fırsat'}</h2><form id="rkf" class="kys" novalidate><div class="fgrid">
      <label>Tür${sel('rf1', ['Risk', 'Fırsat'], w[1] || 'Risk')}</label><label>No<input type="text" id="rf0" maxlength="20" value="${r ? v(0) : rkNext(R, 'Risk')}"></label><label>Sahip<input type="text" id="rf9" maxlength="80" value="${v(9)}"></label>
      <label class="w3">Tanım<textarea id="rf2" rows="2" maxlength="500">${v(2)}</textarea></label>
      <label>O (olasılık 1-5)${sel('rf3', [1, 2, 3, 4, 5], w[3] || 3)}</label><label>E/F (etki / fayda 1-5)${sel('rf4', [1, 2, 3, 4, 5], w[4] || 3)}</label><label>Puan · Seviye<input type="text" id="rfp" readonly></label>
      <label class="w3">Önlem<textarea id="rf7" rows="2" maxlength="1000">${v(7)}</textarea></label><label class="w3">Gerçekleşirse aksiyon<textarea id="rf8" rows="2" maxlength="1000">${v(8)}</textarea></label>
      <label>Hedef tarih<input type="date" id="rf10" value="${/^\d{4}-/.test(w[10] || '') ? v(10) : ''}"></label><label>Durum${sel('rf11', RK_ST.filter(x => x !== 'İptal' || w[11] === x), w[11] || 'Açık')}</label><label>Açılış tarihi<input type="date" id="rfo" value="${esc((r && r.data.opened) || today())}"></label>
      <label class="w2">Dayanak<input type="text" id="rf12" maxlength="500" value="${v(12)}"></label></div><p><button class="btn primary">Kaydet</button> <button type="button" class="btn" data-a="x">Vazgeç</button></p></form></section>`;
    const pt = () => { const x = (+q('#rf3').value) * (+q('#rf4').value); q('#rfp').value = x + ' · ' + rkLv(x); }; pt(); q('#rf3').onchange = q('#rf4').onchange = pt;
    q('#rf1').onchange = e => { if (!r) q('#rf0').value = rkNext(R, e.target.value); };
    q('#rkf').onsubmit = e => { e.preventDefault(); return busy(e, async () => {
      const v = i => q('#rf' + i).value.trim(), o = +v(3), f = +v(4), p = o * f, no = v(0), od = r ? r.data : {}, st = v(11);
      if (!no || !v(2)) return toast('No ve tanım gerekli', true);
      if (R.some(x => x !== r && (x.data.row || [])[0] === no)) return toast('Bu No zaten var', true);
      const row = [no, v(1), v(2), String(o), String(f), String(p), rkLv(p), v(7), v(8), v(9), v(10), st, v(12)], label = (no + ' · ' + row[2]).slice(0, 200);
      const data = { ...od, row, opened:q('#rfo').value || od.opened || today(), closed:RK_OPEN.includes(st) ? null : od.closed || today() };   // kapanış tarihi durum kapanışa geçince bugün yazılır
      const x = r ? await sb.from('kys_records').update({ label, data }).eq('id', r.id).select('id') : await sb.from('kys_records').insert({ code, kind:'row', label, data }).select('id');
      if (x.error || !x.data || !x.data.length) return toast(x.error ? dbErr(x.error) : 'Kaydedilemedi', true);
      mode = null; toast('Kaydedildi'); ld(); }); }; };
  const draw = () => {
    box.innerHTML = `${err ? `<div class="empty">${esc(err)}</div>` : ''}${legacy ? '<p class="banner noprint">Satırlar henüz Acrome ERP yazılımına aktarılmadı; yayınlanan döküm gösteriliyor, düzenlenemez.</p>' : ''}
    <div class="toolbar noprint"><select id="rkst" aria-label="Durum"><option value="all">Durum: tümü</option><option value="act">Açık + İzlemede</option>${RK_ST.map(s => `<option value="${s}">${s}</option>`).join('')}</select>
      <select id="rkt1" aria-label="Tür"><option value="">Tür: tümü</option><option>Risk</option><option>Fırsat</option></select><select id="rklv" aria-label="Seviye"><option value="">Seviye: tümü</option>${RK_LV.map(s => `<option>${s}</option>`).join('')}</select>
      <input type="search" id="rks" placeholder="Ara…" maxlength="60" aria-label="Ara"><span class="sub" id="rkn"></span><span style="flex:1"></span><button type="button" class="btn" id="rkcsv">CSV indir</button>${ed && !legacy ? '<button type="button" class="btn primary" data-a="n">Yeni risk / fırsat</button>' : ''}</div>
    <div id="rkp" class="noprint"></div><div class="rk-wrap" id="rkt"></div>`;
    q('#rkst').value = F.st; q('#rkt1').value = F.t; q('#rklv').value = F.lv; q('#rks').value = F.s;
    q('#rkst').onchange = e => { F.st = e.target.value; drawT(); }; q('#rkt1').onchange = e => { F.t = e.target.value; drawT(); }; q('#rklv').onchange = e => { F.lv = e.target.value; drawT(); }; q('#rks').oninput = e => { F.s = e.target.value.trim(); drawT(); };
    q('#rkcsv').onclick = () => { const lines = [[...it.columns, 'Açılış', 'Kapanış', 'Açık süre', 'Siparişler'], ...vis().map(r => [...it.columns.map((c, j) => rkG(r).w[j] ?? ''), r.data.opened || '', r.data.closed || '', rkAge(r.data.opened, r.data.closed), dl(r.id).map(refNo).join(' ')])]
        .map(x => x.map(c => `"${csvSafe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines], { type:'text/csv;charset=utf-8' })); a.download = `risk-kaydi-${today()}.csv`; a.click(); };
    drawT(); drawP(); };
  box.onclick = async e => { const b = e.target.closest('[data-a],[data-add],[data-un]'); if (!b) return; const tr0 = b.closest('tr'), id = tr0 ? +tr0.dataset.r : 0, r = R.find(x => x.id === id) || (mode && mode.r);
    if (b.dataset.a === 'n') { mode = { k:'n' }; drawP(); q('#rkp').scrollIntoView({ block:'nearest' }); }
    else if (b.dataset.a === 'e') { mode = { k:'e', r }; drawP(); q('#rkp').scrollIntoView({ block:'nearest' }); }
    else if (b.dataset.a === 'l') { mode = { k:'l', r }; drawP(); q('#rkls').focus(); }
    else if (b.dataset.a === 'x') { mode = null; drawP(); }
    else if (b.dataset.a === 'can') qCancel(b, 'kys_records', r.id, ld);
    else if (b.dataset.a === 'd') { if (!confirmTwice(b, 'Emin misin?')) return; const x = await sb.from('kys_records').delete().eq('id', r.id).select('id'); if (x.error || !x.data || !x.data.length) return toast(x.error ? dbErr(x.error) : 'Silinemedi', true); toast('Silindi'); ld(); }
    else if (b.dataset.add) { const did = +b.dataset.add, x = await sb.from('kys_row_deals').insert({ row_id:r.id, deal_id:did }).select('deal_id'); if (x.error || !x.data || !x.data.length) return toast(x.error ? dbErr(x.error) : 'Bağlanamadı', true);
      (D[r.id] = D[r.id] || []).push(did); drawT(); drawP(); q('#rkls').focus(); }
    else if (b.dataset.un) { e.preventDefault(); const did = +b.dataset.un, x = await sb.from('kys_row_deals').delete().eq('row_id', r.id).eq('deal_id', did).select('deal_id'); if (x.error || !x.data || !x.data.length) return toast(x.error ? dbErr(x.error) : 'Kaldırılamadı', true);
      D[r.id] = D[r.id].filter(i => i !== did); drawT(); drawP(); } };
  ld();
}
// Bilgi varlığı (ACR-LS-RK-03) ve tedarikçi (ACR-LS-RK-04) risk kayıtları canlı: kys_records 'row', data = { row:[12 sütun], st, due, owner_id, supplier_id, opened, closed }
// Aksiyon tarihi gelince sorumluya e-posta (q_rk3_remind, her sabah). Seviye puandan hesaplanır.
const RK3_G = { 'ACR-LS-RK-03':{ 'Bilgi varlığı':'BV-', 'Diğer':'DG-' }, 'ACR-LS-RK-04':{ 'Tedarikçi':'TR-' } };
const rkLvPill = p => { const l = rkLv(p); return `<span class="pill ${l === 'Kritik' || l === 'Yüksek' ? 'sp-high' : l === 'Orta' ? 'p-amber' : 'p-green'}">${p} · ${l}</span>`; };
async function kysRisk3(K, it){
  const box = q('#krisk'), code = it.code, GR = RK3_G[code], G0 = Object.keys(GR)[0], SUP = code === 'ACR-LS-RK-04', KL = SUP ? 'Tedarikçi / kalem' : 'Varlık', ed = canQ() && can('kalite', 'admin'), F = { st:'act', g:'', lv:'', s:'' }; let R = [], ppl = [], sups = [], mode = null, err = '', legacy = false;
  const tr = s => String(s).toLocaleLowerCase('tr'), G = r => { const w = r.data.row || [], p = (+w[4] || 0) * (+w[5] || 0) || +w[6] || 0; return { w, p, st:r.data.st || 'Açık', due:r.data.due || '' }; };
  const late = r => { const { st, due } = G(r); return RK_OPEN.includes(st) && /^\d{4}-/.test(due) && due < today(); };
  const vis = () => R.filter(r => { const { w, p, st } = G(r); return (F.st === 'all' || (F.st === 'act' ? RK_OPEN.includes(st) : F.st === 'late' ? late(r) : st === F.st)) && (!F.g || w[1] === F.g) && (!F.lv || rkLv(p) === F.lv) && (!F.s || tr(w.join(' ')).includes(tr(F.s))); });
  const supName = id => (sups.find(x => x.id === id) || {}).name || '';
  const ld = async () => {
    const [a, b, c] = await Promise.all([sb.from('kys_records').select('*').eq('code', code).eq('kind', 'row').is('project_id', null).order('id'), people().catch(() => []), sb.from('suppliers').select('id,name').order('name')]);
    err = a.error ? dbErr(a.error) : ''; R = a.data || []; ppl = b || []; sups = c.data || [];
    legacy = !R.length && !a.error; if (legacy) R = (it.rows || []).map(row => ({ id:null, data:{ row, st:'Açık' } }));
    draw(); };
  const drawT = () => { const V = vis(); q('#r3n').textContent = V.length + ' / ' + R.length;
    q('#r3t').innerHTML = `<table class="rkt"><thead><tr>${['No', 'Grup', KL, 'Tehdit / risk', 'O', 'E', 'Puan', 'Mevcut kontrol', 'Ek önlem / aksiyon', 'Sahip', 'Aksiyon tarihi', 'Durum', 'Kaynak'].map(c => `<th class="nosort">${c}</th>`).join('')}<th class="nosort noprint"></th></tr></thead><tbody>${V.map(r => { const { w, p, st, due } = G(r), lt = late(r);
      return `<tr style="cursor:default" data-r="${r.id}"${lt ? ' class="rk-late"' : ''}><td class="nw">${esc(w[0])}</td><td>${esc(w[1])}</td><td>${esc(w[2])}${r.data.supplier_id ? `<div class="sub"><a href="#/tedarikciler/${r.data.supplier_id}">${esc(supName(r.data.supplier_id) || 'tedarikçi kartı')} →</a></div>` : ''}</td><td>${esc(w[3])}</td><td>${esc(w[4])}</td><td>${esc(w[5])}</td><td class="nw">${p ? rkLvPill(p) : ''}</td>
        <td>${esc(w[8])}</td><td>${esc(w[9])}</td><td>${esc(w[10])}</td><td class="nw">${/^\d{4}-/.test(due) ? fmtD(due) : ''}${lt ? '<div class="sub">gecikti</div>' : ''}</td><td>${esc(st)}${st === 'İptal' && r.cancel_reason ? `<div class="sub">${esc(r.cancel_reason)}</div>` : ''}</td><td>${esc(w[11])}</td>
        <td class="noprint nw">${r.id && ed ? '<button type="button" class="btn sm" data-a="e">Düzenle</button> ' + (st === 'İptal' ? '' : '<button type="button" class="btn sm" data-a="can">İptal et</button>') + (can('admin') ? ' <button type="button" class="btn sm" data-a="d">Sil</button>' : '') : ''}</td></tr>`; }).join('') || '<tr><td colspan="14" class="sub">Bu süzgeçle kayıt yok.</td></tr>'}</tbody></table>`; };
  const drawP = () => { const p = q('#r3p'); if (!mode) return (p.innerHTML = '');
    const r = mode.r, d = r ? r.data : {}, w = d.row || [], v = i => esc(w[i] ?? ''), sel = (id, o, cur) => `<select id="${id}">${o.map(x => Array.isArray(x) ? x : [x, x]).map(([k, l]) => `<option value="${esc(k)}"${String(cur ?? '') === String(k) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const next = g => { const pre = GR[g] || 'DG-'; return pre + String(1 + Math.max(0, ...R.map(x => (x.data.row || [])[0] || '').filter(n => n.startsWith(pre)).map(n => parseInt(n.slice(3), 10) || 0))).padStart(2, '0'); };
    p.innerHTML = `<section class="panel mt"><h2>${r ? esc(w[0]) + ' düzenle' : 'Yeni risk'}</h2><form id="r3f" class="kys" novalidate><div class="fgrid">
      <label>Grup${sel('r3g', [...new Set([...Object.keys(GR), w[1]].filter(Boolean))], w[1] || G0)}</label><label>No<input type="text" id="r3no" maxlength="20" value="${r ? v(0) : next(G0)}"></label>${SUP ? `<label>Tedarikçi <span class="hint">ERP kaydı</span>${sel('r3sup', [['', '—'], ...sups.map(x => [x.id, x.name])], d.supplier_id || '')}</label>` : `<input type="hidden" id="r3sup" value="${esc(d.supplier_id || '')}">`}
      <label class="w3">${KL}<input type="text" id="r3a" maxlength="300" value="${v(2)}"></label><label class="w3">Tehdit / risk<textarea id="r3t2" rows="2" maxlength="500">${v(3)}</textarea></label>
      <label>O (olasılık 1-5)${sel('r3o', [1, 2, 3, 4, 5], w[4] || 3)}</label><label>E (etki 1-5)${sel('r3e', [1, 2, 3, 4, 5], w[5] || 3)}</label><label>Puan · seviye<input type="text" id="r3p2" readonly></label>
      <label class="w3">Mevcut kontrol<textarea id="r3c" rows="2" maxlength="1000">${v(8)}</textarea></label><label class="w3">Ek önlem / aksiyon<textarea id="r3x" rows="2" maxlength="1000">${v(9)}</textarea></label>
      <label>Sorumlu (hatırlatma gider)${sel('r3own', [['', '—'], ...ppl.map(x => [x.id, x.name])], d.owner_id || '')}</label><label>Sahip (metin) <span class="hint">sorumlu seçilmezse</span><input type="text" id="r3ow" maxlength="120" value="${d.owner_id ? '' : v(10)}"></label><label>Aksiyon tarihi<input type="date" id="r3due" value="${esc(/^\d{4}-/.test(d.due || '') ? d.due : '')}"></label>
      <label>Durum${sel('r3st', RK_ST.filter(x => x !== 'İptal' || d.st === x), d.st || 'Açık')}</label><label class="w2">Kaynak / dayanak<input type="text" id="r3k" maxlength="300" value="${v(11)}"></label></div>
      <p><button class="btn primary">Kaydet</button> <button type="button" class="btn" data-a="x">Vazgeç</button></p></form></section>`;
    const pt = () => { const x = (+q('#r3o').value) * (+q('#r3e').value); q('#r3p2').value = x + ' · ' + rkLv(x); }; pt(); q('#r3o').onchange = q('#r3e').onchange = pt;
    q('#r3g').onchange = e => { if (!r) q('#r3no').value = next(e.target.value); };
    q('#r3f').onsubmit = e => { e.preventDefault(); return busy(e, async () => {
      const g = id => q('#' + id).value.trim(), o = +g('r3o'), ef = +g('r3e'), pp = o * ef, no = g('r3no'), own = g('r3own'), st = g('r3st');
      if (!no || !g('r3a')) return toast('No ve ' + KL.toLocaleLowerCase('tr') + ' gerekli', true);
      if (R.some(x => x !== r && (x.data.row || [])[0] === no)) return toast('Bu No zaten var', true);
      const owner = own ? (ppl.find(x => x.id === own) || {}).name || '' : g('r3ow');
      const row = [no, g('r3g'), g('r3a'), g('r3t2'), String(o), String(ef), String(pp), rkLv(pp), g('r3c'), g('r3x'), owner, g('r3k')];
      const data = { ...d, row, st, due:g('r3due') || null, owner_id:own || null, supplier_id:g('r3sup') ? +g('r3sup') : null, opened:d.opened || today(), closed:RK_OPEN.includes(st) ? null : d.closed || today() };
      if (data.due !== d.due) delete data.notified_for;       // yeni aksiyon tarihi için hatırlatma yeniden gider
      const label = (no + ' · ' + row[2]).slice(0, 200), x = r ? await sb.from('kys_records').update({ label, data }).eq('id', r.id).select('id') : await sb.from('kys_records').insert({ code, kind:'row', label, data }).select('id');
      if (x.error || !x.data || !x.data.length) return toast(x.error ? dbErr(x.error) : 'Kaydedilemedi', true);
      mode = null; toast('Kaydedildi'); ld(); }); }; p.scrollIntoView({ block:'nearest' }); };
  const draw = () => {
    box.innerHTML = `${err ? `<div class="empty">${esc(err)}</div>` : ''}${legacy ? '<p class="banner noprint">Satırlar henüz Acrome ERP yazılımına aktarılmadı; yayınlanan döküm gösteriliyor.</p>' : ''}
    <div class="toolbar noprint"><select id="r3s" aria-label="Durum"><option value="all">Durum: tümü</option><option value="act">Açık + İzlemede</option><option value="late">Aksiyon tarihi geçmiş</option>${RK_ST.map(s => `<option>${s}</option>`).join('')}</select>
      <select id="r3gf" aria-label="Grup"${Object.keys(GR).length < 2 ? ' hidden' : ''}><option value="">Grup: tümü</option>${Object.keys(GR).map(s => `<option>${s}</option>`).join('')}</select><select id="r3lv" aria-label="Seviye"><option value="">Seviye: tümü</option>${RK_LV.map(s => `<option>${s}</option>`).join('')}</select>
      <input type="search" id="r3q" placeholder="Ara…" maxlength="60" aria-label="Ara"><span class="sub" id="r3n"></span><span style="flex:1"></span><button type="button" class="btn" id="r3csv">CSV indir</button>${ed && !legacy ? '<button type="button" class="btn primary" data-a="n">Yeni risk</button>' : ''}</div>
    <div id="r3p" class="noprint"></div><div class="rk-wrap" id="r3t"></div>`;
    q('#r3s').value = F.st; q('#r3gf').value = F.g; q('#r3lv').value = F.lv; q('#r3q').value = F.s;
    q('#r3s').onchange = e => { F.st = e.target.value; drawT(); }; q('#r3gf').onchange = e => { F.g = e.target.value; drawT(); }; q('#r3lv').onchange = e => { F.lv = e.target.value; drawT(); }; q('#r3q').oninput = e => { F.s = e.target.value.trim(); drawT(); };
    q('#r3csv').onclick = () => { const lines = [['No', 'Grup', KL, 'Tehdit / risk', 'O', 'E', 'Puan', 'Seviye', 'Mevcut kontrol', 'Ek önlem / aksiyon', 'Sahip', 'Kaynak', 'Aksiyon tarihi', 'Durum', 'Tedarikçi'], ...vis().map(r => [...(r.data.row || []).slice(0, 12), r.data.due || '', G(r).st, supName(r.data.supplier_id)])]
        .map(x => x.map(c => `"${csvSafe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines], { type:'text/csv;charset=utf-8' })); a.download = `${SUP ? 'tedarikci' : 'bilgi-varligi'}-risk-${today()}.csv`; a.click(); };
    drawT(); drawP(); };
  box.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; const r = R.find(x => x.id === +(b.closest('tr') || { dataset:{} }).dataset.r);
    if (b.dataset.a === 'n') { mode = { k:'n' }; drawP(); } else if (b.dataset.a === 'e') { mode = { k:'e', r }; drawP(); } else if (b.dataset.a === 'x') { mode = null; drawP(); }
    else if (b.dataset.a === 'can') qCancel(b, 'kys_records', r.id, ld);
    else if (b.dataset.a === 'd') { if (!confirmTwice(b, 'Emin misin?')) return; const x = await sb.from('kys_records').delete().eq('id', r.id).select('id'); if (x.error || !x.data || !x.data.length) return toast(x.error ? dbErr(x.error) : 'Silinemedi', true); toast('Silindi'); ld(); } };
  ld();
}
// uzun metin kutuları içerik kadar uzar (ekranda ve yazdırmada kesilmesin)
const kGrow = el => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; };
const kGrowAll = () => qa('#ksheet textarea.ag').forEach(kGrow);
document.addEventListener('input', e => { if (e.target.matches && e.target.matches('#ksheet textarea.ag')) kGrow(e.target); });
addEventListener('beforeprint', kGrowAll); addEventListener('afterprint', kGrowAll);
// yazdırmada boş tarih kutusu gg.aa.yyyy maskesi basmasın
addEventListener('beforeprint', () => qa('#ksheet input[type=date]').forEach(x => { if (!x.value) { x.type = 'text'; x.dataset.wasDate = '1'; } }));
addEventListener('afterprint', () => qa('#ksheet input[data-was-date]').forEach(x => { x.type = 'date'; delete x.dataset.wasDate; }));
function kysRecalc(){
  qa('#ksheet .ftable').forEach(w => {
    let calc = []; try { calc = JSON.parse(w.dataset.calc || '[]'); } catch {}
    qa('tbody tr', w).forEach(tr => { const get = j => { const x = tr.querySelector(`[data-c="${j}"]`); return x ? kNum(x.value) : kNum(tr.children[j]?.textContent); };
      calc.forEach(k => { const a = get(k.a), b = get(k.b), out = tr.querySelector(`[data-c="${k.col}"]`); if (out) out.value = a == null || b == null ? '' : kFmt(k.op === 'mul' ? a * b : k.op === 'sub' ? a - b : a + b); }); });
    if (w.dataset.mtbf !== '') { const vals = qa(`[data-c="${+w.dataset.mtbf}"]`, w).map(e => kNum(e.value)).filter(x => x && x > 0), o = w.querySelector('.mtbf-out');
      if (o) o.textContent = vals.length ? `Seri sistem MTBF ≈ ${kFmt(1 / vals.reduce((t, x) => t + 1 / x, 0))} saat (${vals.length} bileşen, 1/Σ(1/MTBFᵢ)).` : 'Seri sistem MTBF: bileşen MTBF değerleri girildiğinde hesaplanır.'; }
  });
}
// form kayıtları alan anahtarıyla saklanır (data.v = { 'grup:etiket': değer }); alan sırası değişse de eski kayıt doğru açılır
// data.log: her kaydedişte durum (aynı gün aynı durum tek satır) — gözden geçirme geçmişi
const kLogH = log => (log || []).length ? `<div class="sec"><h3>Durum / gözden geçirme geçmişi</h3>${kTblRaw(['Tarih', 'Durum', 'Kaydeden'], log.slice().reverse().map(x => [fmtD(x.d), x.st || '—', x.by || '']))}</div>` : '';
// kaydın değerlerini forma yazar; tarih olarak okunamayan eski değer metin kutusunda kalır
function kysFill(sheet, v){ kysFitRows(sheet, v);
  qa('[data-k]', sheet).forEach(x => { const val = v[x.dataset.k]; delete x.dataset.auto; if (x.type === 'checkbox' || x.type === 'radio') x.checked = !!val; else if (x.tagName === 'SELECT' && val && ![...x.options].some(o => o.value === val)) { x.add(new Option(val, val)); x.value = val; }
    else if (x.type === 'date' && val && !/^\d{4}-\d\d-\d\d$/.test(kDateIn(val))) { x.type = 'text'; x.value = val; } else x.value = x.type === 'date' ? kDateIn(val) : val ?? ''; }); }
let kysRecData = null;
function kysFormBind(K, it, P){
  const sheet = q('#ksheet'), box = q('#krecs'), F = () => qa('[data-k]', sheet), who = r => `${esc(r.updated_by_name || r.created_by_name || '')} · ${fmtDT(r.updated_at)}`;
  let kAll = false; const kRid = +new URLSearchParams(location.hash.split('?')[1] || '').get('r') || 0;
  const KDf = it.code === KD; let alim = null;
  // alıma bağlı FR-KD-01: alım bilgisi kutusu; kontrol bekliyorsa stok kalemi seçimi ve uygunsuzluk seçeneği
  const kdShow = async pid => { let b = q('#kdbox'); if (!KDf) return; if (!b) { q('.savebar').insertAdjacentHTML('beforebegin', '<div class="banner info noprint" id="kdbox" hidden></div>'); b = q('#kdbox'); }
    alim = pid ? (await sb.from('purchases').select('id,item_name,item_id,qty,status,inspection_status,supplier_id,supplier_text').eq('id', pid).maybeSingle()).data : null;
    if (!alim) { b.hidden = true; b.innerHTML = ''; qa('[data-k^="D. Karar:Sonuç:"]', sheet).forEach(x => { x.disabled = false; }); return; }
    const wait = alim.inspection_status === 'bekliyor';
    b.innerHTML = `<b>Alıma bağlı giriş kontrolü:</b> <a href="#/alimlar/${alim.id}">Alım #${alim.id} · ${esc(alim.item_name)}${alim.qty == null ? '' : ' · ' + fmtQ(alim.qty) + ' adet'}</a> · ${insPill(alim.inspection_status)}
      ${wait ? `<p class="small" style="margin:6px 0 0">Kaydedince D. Karar bölümündeki sonuç stoğa işlenir: Kabul ve Şartlı kabul stoğa girer, Red girmez ve uygunsuzluk formu açılır. Şartlı kabulde sorun / sapma Notlar alanına yazılır.</p>
        ${alim.item_id ? '' : `<div class="f" style="margin-top:8px"><span>Stok kalemi <span class="hint">stoğa girecek parça</span></span>${cbxHtml('kditem', (S.items || []).map(i => ({ v:i.id, label:i.name })), '', { field:'kd_item', label:'Stok kalemi', ph:'Parça ara…' })}</div>
        <label class="chk" style="display:flex;gap:6px;align-items:center;margin:6px 0;cursor:pointer"><input type="checkbox" id="kdnostk"> Stoksuz kalem <span class="hint">stoğa girmez</span></label>`}
        <label class="chk" style="display:flex;gap:6px;align-items:center;margin:6px 0;cursor:pointer"><input type="checkbox" id="kdncr"> Kaydettikten sonra uygunsuzluk aç</label>` : ''}`;
    b.hidden = false; if (wait && !alim.item_id) cbxBind(b, 'kditem', () => (S.items || []).map(i => ({ v:i.id, label:i.name })));
    // karar stoğa işlendikten sonra formdaki sonuç değiştirilemez (stok ve şartlı kabul kaydı ile aynı kalsın)
    qa('[data-k^="D. Karar:Sonuç:"]', sheet).forEach(x => { x.disabled = !wait; });
    if (!wait) b.insertAdjacentHTML('beforeend', '<p class="small" style="margin:6px 0 0">Karar stoğa işlendi; Sonuç değiştirilemez. Değişmesi gerekirse alımın durumu geri alınır ve kontrol bu formdan yeniden yapılır.</p>'); };
  const kdPre = async pid => {   // ?alim=ID: bu alımın formu varsa o açılır, yoksa alım bilgisiyle dolar
    const { data:ex } = await sb.from('kys_records').select('id').eq('code', KD).eq('kind', 'form').eq('data->>purchase_id', String(pid)).is('cancelled_at', null).maybeSingle();
    if (ex) { location.replace(kdHref('r=' + ex.id)); return; }
    await kdShow(pid); if (!alim) return toast('Alım bulunamadı', true);
    const setV = (k, val) => { const x = q(`[data-k="${CSS.escape(k)}"]`, sheet); if (!x || !val) return; if (x.tagName === 'SELECT' && ![...x.options].some(o => o.value === val)) x.add(new Option(val, val)); x.value = val; delete x.dataset.auto; };
    setV('A. Denetim:Denetim türü', 'Giriş kontrol'); setV('A. Denetim:Tedarikçi', supName(alim.supplier_id) || alim.supplier_text || '');
    setV('A. Denetim:Sipariş / alım talebi / irsaliye no', 'Alım #' + alim.id); setV('A. Denetim:Parça no / revizyon / çizim no', alim.item_name);
    setV('A. Denetim:Kontrolü yapan', S.profile.full_name || S.profile.email); kGrowAll(); };
  const list = async () => { let qq = sb.from('kys_records').select('*').eq('code', it.code).eq('kind', 'form'); if (P) qq = qq.eq('project_id', P.id);
    const { data, error } = await qq.order('id', { ascending:false }), R = data || [];
    box.innerHTML = `<h2>Kayıtlar <span class="tcount">${R.length}</span></h2>` + (error ? `<div class="empty">${esc(dbErr(error))}</div>` : R.length ? `<div class="tablewrap"><table><thead><tr><th class="nosort">Kayıt no</th><th class="nosort">Kayıt</th><th class="nosort">Proje</th><th class="nosort">Durum</th><th class="nosort">Son değişiklik</th><th class="nosort"></th></tr></thead><tbody>${R.filter((r, i) => kAll || i < 5 || r.id === kRid).map(r => `<tr style="cursor:default" data-r="${r.id}"><td class="mono">${esc(r.record_no || '')}</td><td>${esc(r.label || '—')}</td><td>${esc((kPj(K, r.project_id) || {}).code || '')}</td><td>${esc(r.status || '')}${r.cancelled_at ? `<div class="sub">${esc(r.cancel_reason || '')}</div>` : ''}</td><td class="sub">${who(r)}</td><td><button type="button" class="btn sm kopen">Aç</button> ${r.cancelled_at || !canQ() ? '' : '<button type="button" class="btn sm kcan">İptal et</button> '}${can('admin') ? '<button type="button" class="btn sm kdel">Sil</button>' : ''}</td></tr>`).join('')}</tbody></table></div>${R.length > 5 && !kAll ? `<p class="noprint" style="margin:6px 0 0"><span class="sub">Son 5 kayıt gösteriliyor.</span> <button type="button" class="btn sm" id="kall">Tümünü göster (${R.length})</button>${it.header ? ` <a class="btn sm" href="#/kalite/m/${esc(it._m.id)}">Süreç sayfasında süz →</a>` : ''}</p>` : ''}` : '<p class="note">Bu formla henüz kayıt açılmadı. Formu doldurup "Kaydet" ile saklayın; kayıt numarası otomatik verilir.</p>');
    q('#kall', box) && (q('#kall', box).onclick = () => { kAll = true; list(); });
    qa('.kopen', box).forEach(b => b.onclick = async () => { const rid = +b.closest('tr').dataset.r, { data:r } = await sb.from('kys_records').select('*').eq('id', rid).maybeSingle(); if (!r) return toast('Kayıt okunamadı', true);
      const v = (r.data && r.data.v) || {}; kysFill(sheet, v);
      kysRec = r.id; kysRecData = r.data || {}; q('#ksave').disabled = !!r.cancelled_at; const lg = q('#klog', sheet); if (lg) lg.innerHTML = kLogH(kysRecData.log); const no = q('.krno', sheet); if (no) no.value = r.record_no || ''; q('#kcur').textContent = 'Açık kayıt: ' + (r.record_no || '') + (r.cancelled_at ? ' · iptal edildi, değiştirilemez' : ''); kysRecalc(); kGrowAll(); kdShow(kysRecData.purchase_id || null); window.scrollTo(0, 0); });
    qa('.kcan', box).forEach(b => b.onclick = () => { const rid = +b.closest('tr').dataset.r; qCancel(b, 'kys_records', rid, () => { if (kysRec === rid) q('#kclear').click(); else list(); }); });
    qa('.kdel', box).forEach(b => b.onclick = async () => { if (!confirmTwice(b, 'Emin misin?')) return; const rid = +b.closest('tr').dataset.r;
      const { error } = await sb.from('kys_records').delete().eq('id', rid); if (error) return toast(dbErr(error), true); if (kysRec === rid) { kysRec = null; kysRecData = null; q('#kcur').textContent = ''; } toast('Silindi'); list(); }); };
  // aramadan gelen bağlantı (#/kalite/i/KOD?r=ID) o kaydı açık getirir
  list().then(() => { const sp = new URLSearchParams(location.hash.split('?')[1] || ''), rid = +sp.get('r'), b = rid && q(`tr[data-r="${rid}"] .kopen`, box); if (b) b.click(); else if (KDf && +sp.get('alim')) kdPre(+sp.get('alim')); });
  q('#ksave').onclick = e => busy(e.currentTarget, async () => { const v = {}; F().forEach(x => { v[x.dataset.k] = x.type === 'checkbox' || x.type === 'radio' ? x.checked : x.value; });
    if (!F().filter(x => !x.dataset.auto && !x.dataset.proj).some(x => x.type === 'checkbox' || x.type === 'radio' ? x.checked : x.value.trim())) return toast('Form boş', true);
    const miss = qa('[data-req]', sheet).filter(x => !x.value.trim()); if (miss.length) { miss[0].focus(); return toast('Zorunlu alan boş: ' + miss.map(x => (x.closest('label') || {}).firstChild?.textContent || '').join(', '), true); }
    const pe = q('[data-proj]', sheet), pid = pe && pe.value ? +pe.value : P ? P.id : null, s = k => typeof v[k] === 'string' ? v[k].trim() : '';
    const kdPid = KDf ? (kysRec && kysRecData && kysRecData.purchase_id) || (alim && alim.id) || null : null; let kdDone = '', kdReq = null;
    if (kdPid && alim && alim.id === kdPid && alim.inspection_status === 'bekliyor') {
      const res = KD_RES[kdRes(v)], note = s('D. Karar:Notlar'), kb = q('#kdbox'), item = kb && q('input[name=kd_item]', kb), noStk = !!(q('#kdnostk') && q('#kdnostk').checked);
      if (!res) return toast('D. Karar bölümünde sonucu seçin (Kabul, Şartlı kabul ya da Red)', true);
      if (res === 'sartli' && note.length < 3) return toast('Şartlı kabulde Notlar alanına sorun / sapmayı yazın', true);
      if (res !== 'kaldi' && !alim.item_id && !(item && item.value) && !noStk) return toast('Stok kalemini seçin ya da "Stoksuz kalem" işaretleyin', true);
      kdReq = { p_purchase:kdPid, p_result:res, p_note:res === 'sartli' ? null : note || null, p_deviation:res === 'sartli' ? note : null, p_item:item && item.value ? +item.value : null, p_no_stock:noStk }; }
    const txt = F().filter(x => !x.dataset.proj && x.type !== 'checkbox' && x.type !== 'radio').map(x => x.value.trim()).filter(Boolean);
    const st = it.header ? s('h:Durum') || null : null, log = [...((kysRec && kysRecData && kysRecData.log) || [])], last = log[log.length - 1], me = S.profile.full_name || S.profile.email;
    if (it.header && !(last && last.d === today() && last.st === st)) log.push({ d:today(), st, by:me });
    const o = { project_id:pid, label:(it.header ? [(kPj(K, pid) || {}).code, s('h:Kayıt sahibi'), (/^\d{4}-\d\d-\d\d$/.test(s('h:Tarih')) ? fmtD(s('h:Tarih')) : s('h:Tarih'))] : txt.slice(0, 2)).filter(Boolean).join(' · ').slice(0, 200) || null, status:st, data:{ v, ...(it.header ? { log } : {}), ...(kdPid ? { purchase_id:kdPid } : {}) } };
    const r = kysRec ? await sb.from('kys_records').update(o).eq('id', kysRec).select('id,record_no') : await sb.from('kys_records').insert({ ...o, code:it.code, kind:'form' }).select('id,record_no');
    if (r.error || !r.data || !r.data.length) return toast(r.error ? dbErr(r.error) : 'Kaydedilemedi', true);
    // form önce kaydedilir; stok işlemi başarısızsa form durur, düzeltip yeniden kaydedince tekrar denenir
    if (kdReq) { const { error } = await sb.rpc('purchase_inspect', kdReq); if (error) { kysRec = r.data[0].id; kysRecData = o.data; list(); return toast('Form kaydedildi ama stoğa işlenemedi: ' + dbErr(error), true); }
      alim.inspection_status = kdReq.p_result; kdDone = kdReq.p_result; S.stockLoaded = false; loadPurCount(); }
    kysRec = r.data[0].id; kysRecData = o.data; const lg = q('#klog', sheet); if (lg) lg.innerHTML = kLogH(log); S._gsx = null; const no = q('.krno', sheet); if (no) no.value = r.data[0].record_no || ''; q('#kcur').textContent = 'Açık kayıt: ' + (r.data[0].record_no || ''); toast((r.data[0].record_no || 'Kayıt') + ' kaydedildi' + (kdDone ? ' · giriş kontrolü: ' + INS_ST[kdDone] : '')); list();
    if (kdDone && (kdDone === 'kaldi' || (q('#kdncr') && q('#kdncr').checked))) { location.hash = '#/uygunsuzluk-yeni/purchase-' + kdPid; return; }
    if (kdDone) kdShow(kdPid); });
  // adresteki ?r= kaldırılmazsa yeniden çizim aynı kaydı tekrar açar
  q('#kclear').onclick = () => { const h = location.hash.split('?')[0]; if (h !== location.hash) location.hash = h; else viewKys(); };
  sheet.addEventListener('input', e => { if (e.target.dataset) delete e.target.dataset.auto; });
  // CI listesi (ACR-LS-KF-01): içerikte duran projede belgedeki satırlar, diğerlerinde projeye eklenen satırlar; sütun 0 CI no, 1 ad, 6 güncel rev
  const ciL = q('#kcil', sheet), ciFill = async () => { if (!ciL) return; const pe = q('[data-proj]', sheet), pp = pe && pe.value ? kPj(K, pe.value) : P || kPjCode(K, it.pk), ci = K.BY['ACR-LS-KF-01'];
    let rows = []; if (pp && ci && ci.pk === pp.code) rows = ci.rows || []; else if (pp) rows = ((await sb.from('kys_records').select('data').eq('code', 'ACR-LS-KF-01').eq('kind', 'row').eq('project_id', pp.id).is('cancelled_at', null)).data || []).map(r => (r.data || {}).row || []);
    ciL.innerHTML = rows.filter(r => r[0]).map(r => `<option value="${esc(r[0] + (r[6] ? ' / ' + r[6] : ''))}">${esc(r[1] || '')}</option>`).join(''); };
  ciFill(); const pe0 = q('[data-proj]', sheet); if (pe0 && ciL) pe0.addEventListener('change', ciFill);
  let SUPS = []; if (q('[data-sup]', sheet)) sb.from('suppliers').select('id,name').order('name').then(({ data }) => { SUPS = data || [];
    qa('[data-sup]', sheet).forEach(x => { const cur = x.value; x.innerHTML = '<option value=""></option>' + SUPS.map(s0 => `<option>${esc(s0.name)}</option>`).join(''); if (cur && !SUPS.some(s0 => s0.name === cur)) x.add(new Option(cur, cur)); x.value = cur; }); });
  sheet.addEventListener('click', async e => { const b = e.target.closest('.kkarne'); if (!b) return; const w = b.closest('.ftable'), sx = q('[data-sup]', sheet), sp = sx && SUPS.find(s0 => s0.name === sx.value);
    if (!sp) return toast('Önce tedarikçiyi ERP listesinden seçin', true);
    const kk = (await supKarne())[sp.id] || { m:0, k:0, gec:0, sar:0, kal:0, ncr:0 }, ins = kk.gec + kk.sar + kk.kal, set = (ri, t) => { const el = qa('tbody tr', w)[ri]?.querySelector('[data-c="4"]'); if (el) { el.value = t; delete el.dataset.auto; } };
    set(0, kk.m ? `ERP: ${kk.k} / ${kk.m} teslim zamanında (%${Math.round(100 * kk.k / kk.m)})` : 'ERP: termini girilmiş teslim yok');
    set(1, ins ? `ERP: giriş kontrolü ${ins} · ${kk.kal} red (%${kFmt(100 * kk.kal / ins)}) · ${kk.sar} şartlı` : 'ERP: giriş kontrolü kaydı yok');
    set(2, `ERP: ${kk.ncr} uygunsuzluk (alım kaynaklı)`);
    const per = qa('[data-k]', sheet).find(x => /:Karne dönemi$/.test(x.dataset.k)); if (per && !per.value.trim()) per.value = `${fmtD(addDays(today(), -365))} – ${fmtD(today())} (son 12 ay)`;
    kGrowAll(); toast('ERP verisi yazıldı; puanları girin'); });
  sheet.addEventListener('click', e => { const a = e.target.closest('.kradd'), d = e.target.closest('.krdel'), w = (a || d) && e.target.closest('.ftable'); if (!w) return;
    if (a) kysAddRow(w); else { d.closest('tr').remove(); kysReidx(w); } kysRecalc(); kGrowAll(); });
}
// revizyon arşivi (kys_item_revs): geçmiş tablosunda arşivi bulunan revizyona "Göster"; açılan revizyon salt okunur ve yazdırılınca da arşiv olduğu görünür
async function kArch(K, it, P, inst){
  const pid = inst ? P.id : null, cur = inst ? inst.data.rev : it.rev || '00', T = inst ? K.PT.docs[it.code] : null;
  let A = [];
  try { let qq = sb.from('kys_item_revs').select('id,rev,rev_date').eq('code', it.code); qq = pid ? qq.eq('project_id', pid) : qq.is('project_id', null); const { data } = await qq; A = data || []; } catch { return; }
  if (!A.length) return;
  qa('.khist tbody tr').forEach(tr => { const r = A.find(x => x.rev === tr.cells[0].textContent.trim()); if (r) tr.cells[0].insertAdjacentHTML('beforeend', ` <button type="button" class="btn sm noprint karch" data-id="${r.id}">Göster</button>`); });
  const show = async id => {
    const { data:r, error } = await sb.from('kys_item_revs').select('*').eq('id', id).maybeSingle(); if (error || !r) return toast(error ? dbErr(error) : 'Arşiv kaydı bulunamadı', true);
    const a = inst ? r.item : { ...it, ...r.item }, sheet = q('#ksheet'); if (!sheet) return;
    // arşivdeki proje belgesinde süreç bilgisi (_m) yok; şablondan alınır
    const head = kHead(K, { ...it, ...a, _m:it._m }, { title:inst ? T.title : a.title, proj:inst ? P.name : it.pk ? kPName(P || kPjCode(K, it.pk)) : P ? kPName(P) : '', no:inst ? inst.record_no : it.no || it.code, rev:r.rev, date:r.rev_date || '' });
    const hist = h => `<div class="sec"><h3>Revizyon geçmişi</h3>${kTblRaw(['Rev', 'Tarih', 'Açıklama'], (h || []).slice().reverse())}</div>`;
    const m0 = kysMode; kysMode = 'bos';
    const body = inst ? (a.sections || []).map(x => `<div class="sec"><h3>${esc(x.h)}</h3><div class="p">${kText(x.p) || '<span class="sub">—</span>'}</div></div>`).join('') + (T.columns ? kTbl(K, T.columns, a.rows || [], true) : '') + hist(a.history)
      : a.kind === 'doc' ? kSecs(a.sections) + kTables(K, a) + hist(a.history)
      : a.kind === 'register' ? `${a.note ? `<p class="small" style="color:var(--ink)">${kSafe(a.note)}</p>` : ''}${kTbl(K, a.columns, a.rows, true)}${kRefs(a.source)}${hist(a.history)}`
      : a.kind === 'form' ? kysForm(K, a, P) + hist(a.history) : kysReport(K, a) + hist(a.history);
    kysMode = m0;
    sheet.innerHTML = `<p class="banner"><b>ARŞİV · Rev ${esc(r.rev)}${r.rev_date ? ` (${esc(r.rev_date)})` : ''}</b> — yürürlükte değildir; güncel revizyon Rev ${esc(cur)}. <button type="button" class="btn sm noprint" id="kback">Güncel revizyona dön</button></p>${head}${body}<p class="small" style="margin-top:18px">${esc(K.META.footer || '')}</p>`;
    sheet.classList.toggle('wide', (a.columns || (T && T.columns) || []).length > 8);
    qa('input,select,textarea,button:not(#kback)', sheet).forEach(e => { if (e.type === 'checkbox' || e.type === 'radio') e.checked = false; else if (e.tagName !== 'BUTTON') e.value = ''; e.disabled = true; });
    qa('.savebar, #krecs, #kfm, #kinote, #kirev, #kipub, #kisave, #kiopen, .kys-hist').forEach(e => e.hidden = true);
    q('#kback').onclick = () => viewKys(); scrollTo(0, 0); };
  qa('.karch').forEach(b => b.onclick = () => show(+b.dataset.id));
}
async function viewKys(){
  const [, sub, arg, arg2] = location.hash.replace(/^#\/?/, '').split('?')[0].split('/'), code = arg ? decodeURIComponent(arg) : '';
  if (sub === 'yukle') return viewKysUpload();
  const K = await kysLoad();
  if (!K) return shell('kalite', `<div class="pagehead"><div><h1>Kalite Panosu</h1><p class="lede">Belge içeriği henüz yüklenmedi.</p></div></div><p><a class="btn primary" href="#/kalite/yukle">İçerik dosyasını yükle</a></p>`);
  kysRec = null; kysRecData = null;
  const P = sub === 'proje' && /^\d+$/.test(arg || '') ? kPj(K, arg) : null, pc = P && arg2 && arg2 !== 'duzenle' ? decodeURIComponent(arg2) : '';
  if (sub === 'proje' && arg && arg !== 'yeni' && !P) return shell('kalite', `<div class="kys">${kysNav(K, sub)}<h1>Proje bulunamadı</h1><p><a href="#/kalite/proje">Projelere dön</a></p></div>`);
  let inst = null;
  if (pc && kInst(K, P, pc)) inst = (await sb.from('kys_records').select('*').eq('project_id', P.id).eq('code', pc).eq('kind', 'doc').maybeSingle()).data || null;
  const html = sub === 'belgeler' ? kysDocs(K) : sub === 'm' ? kysModule(K, code) : sub === 'i' ? kysItem(K, code)
    : sub === 'proje' ? (arg === 'yeni' ? kysProjectForm(K) : !P ? kysProjects(K) : arg2 === 'duzenle' ? kysProjectForm(K, P) : pc ? (!K.BY[pc] ? '<h1>Belge bulunamadı</h1><p><a href="#/kalite/belgeler">Doküman listesine dön</a></p>' : kInst(K, P, pc) ? kysInst(K, P, pc, inst) : kysItem(K, pc, P)) : await kysProject(K, P))
    : canQ() && yOn('kalite') ? yKys(K) : kysHome(K);
  shell(!canQ() ? 'giris-kontrol' : sub === 'proje' ? 'kalite/proje' : 'kalite', `<div class="kys">${canQ() ? kysNav(K, sub, code) : ''}${html}</div>`);
  q('#kmsel') && (q('#kmsel').onchange = e => { if (e.target.value) location.hash = '#/kalite/m/' + e.target.value; });
  q('#kdq') && (q('#kdq').oninput = e => { kysQ = e.target.value.trim(); q('#kdtb').innerHTML = kysDocsRows(K); });
  q('#kfm') && (q('#kfm').onclick = e => { const m = e.target.dataset.v; if (m) { kysMode = m; viewKys(); } });
  q('#kpf') && kysProjectFormBind(K, arg === 'yeni' ? null : P);
  if (sub === 'm') kysModRecs(K, code);
  if (!sub) kysMine(K);
  if (pc && kInst(K, P, pc)) { if (inst) kArch(K, K.BY[pc], P, inst); return kysInstBind(K, P, pc, inst); }
  const sheet = q('#ksheet'), it = sub === 'i' ? K.BY[code] : pc ? K.BY[pc] : null;
  if (sheet) { sheet.addEventListener('input', kysRecalc); kysRecalc(); }
  if (it) kArch(K, it, P, null);
  if (it && q('#krisk')) return ['ACR-LS-RK-03', 'ACR-LS-RK-04'].includes(it.code) ? kysRisk3(K, it) : kysRisk(K, it);
  if (!it || !q('#krecs')) return;
  if (it.kind === 'form') { kysFormBind(K, it, P); kGrowAll(); } else kysRows(K, it.code, it.columns || [], P);
}
// ---- Dış izleyici (rol dis_kalite): süzülmüş kalite belgeleri, salt okunur
async function startExt(){
  S.ext = null; S.extErr = '';
  try { const { data, error } = await sb.rpc('kys_dis_belgeler'); if (error) throw error;
    if (!data || !data.project) throw new Error('Belgeler alınamadı'); S.ext = { ...kysBuild(data, [data.project]), R:data.records || [] }; }
  catch (e) { S.extErr = dbErr(e); }
  window.onhashchange = navRoute; route();
}
const extStamp = () => `Kontrolsüz kopya · ${S.profile.email} · ${new Date().toLocaleString('tr-TR', { dateStyle:'short', timeStyle:'short' })}`;
addEventListener('beforeprint', () => { const s = q('#extst'); if (s) s.textContent = extStamp(); });
function shellExt(active, html){
  const P = S.ext && S.ext.P[0], nav = [['kalite', 'Genel bakış'], ['kalite/belgeler', 'Doküman listesi'], ...(P ? [['kalite/proje/' + P.id, kPName(P)]] : [])];
  $app.innerHTML = `<a class="skip" href="#main">İçeriğe geç</a><div class="topbar"><a class="brand" href="#/kalite" style="padding:0">${logo()} Acrome</a><button class="btn sm" id="menu" aria-expanded="false" aria-controls="side">Menü</button></div>
  <div class="shell"><aside class="side" id="side"><button class="btn sm side-close" id="sideclose" type="button">Kapat ✕</button>
    <a class="brand" href="#/kalite">${logo()}<div>Acrome<small>Kalite belgeleri</small></div></a>
    <nav class="nav">${nav.map(([h, t]) => `<a href="#/${h}" class="ntop ${active === h ? 'on' : ''}">${ICON.shield}<span>${esc(t)}</span></a>`).join('')}</nav>
    <div class="me"><b>${esc(S.profile.full_name || S.profile.email)}</b>${esc(roleLabel(S.profile))} · <button class="linkbtn" id="lo">Çıkış</button><div class="prefs">${themeSwitch()}</div></div>
  </aside><main class="main" id="main"><p class="extst" id="extst">${esc(extStamp())}</p>${S.profile._preview ? '<div class="pvbar" role="status"><span>👁 <b>Rol önizleme:</b> dış izleyicinin göreceği belgeler.</span><span><a href="#/rol-onizleme">Değiştir</a> · <button class="linkbtn" id="pvexit">Önizlemeden çık</button></span></div>' : ''}${html}</main></div>`;
  const side = q('#side'), open = o => { side.classList.toggle('open', o); q('#menu').setAttribute('aria-expanded', String(o)); };
  q('#lo').onclick = () => sb.auth.signOut();
  q('#menu').onclick = () => open(!side.classList.contains('open')); q('#sideclose').onclick = () => open(false); qa('a', side).forEach(a => a.onclick = () => open(false));
  q('.skip').onclick = e => { e.preventDefault(); const m = q('#main'); m.tabIndex = -1; m.focus(); };
  q('#pvexit') && (q('#pvexit').onclick = () => { try { localStorage.removeItem(PV_KEY); } catch {} location.hash = '#/kullanicilar'; location.reload(); });
}
const extRecs = R => R.length ? `<div class="tablewrap"><table><thead><tr>${['Kayıt no', 'Form', 'Kayıt', 'Durum', 'Son değişiklik'].map(c => `<th class="nosort">${c}</th>`).join('')}</tr></thead><tbody>${R.map(r => `<tr style="cursor:default"><td class="mono nw"><a href="${kHref(r.code, S.ext.P[0])}?r=${r.id}">${esc(r.record_no || r.code)}</a></td><td>${esc((S.ext.BY[r.code] || {}).title || r.code)}</td><td>${esc(r.label || '')}</td><td>${esc(r.status || '')}</td><td class="sub nw">${fmtD((r.updated_at || '').slice(0, 10))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Doldurulmuş form kaydı yok.</p>';
function extHome(K, P){
  return `<h1>Kalite Yönetim Sistemi</h1><p class="lede">Kalite dokümanları, form şablonları ve proje kalite dosyası. Bu sayfalar salt okunurdur.</p>
  <div class="panel"><h3>Proje</h3><a href="#/kalite/proje/${P.id}"><b>${esc(P.name)}</b></a> <code class="small">${esc(P.code)}</code><div class="small">${esc(P.short || '')}</div></div>
  <h2>Süreçler</h2><div class="cards">${K.M.filter(m => m.items.length).map(m => `<a class="card" href="#/kalite/m/${esc(m.id)}"><div class="m">Süreç ${m._no} · Sorumlu: ${esc(m.owner)}</div><div class="t">${esc(m.title)}</div><div class="m">${m.items.length} belge</div></a>`).join('')}</div>`;
}
function extProject(K, P){
  const facts = [['Proje kodu', P.code], ['Tür', KYS_PKIND[P.kind]], ['Müşteri / kurum', P.customer], ['Proje yöneticisi', P.manager], ['Kalite sorumlusu', P.quality_lead], ['Süre', kRange(P)], ['Durum', KYS_PST[P.status]]].filter(r => r[1]).concat(P.facts || []);
  const chain = K.PT.chain.map(([t, c]) => [t, c.filter(x => K.BY[x])]).filter(x => x[1].length), inC = new Set(chain.flatMap(c => c[1])), rest = K.ITEMS.filter(i => i.pk === P.code && !inC.has(i.code));
  return `<h1>${esc(P.name)}</h1><p class="lede">${esc(P.summary || P.short || '')}</p>
  <div class="grid g2"><div class="panel"><h3>Proje kimliği</h3><div class="tablewrap" style="border:0"><table>${facts.map(([k, v]) => `<tr><td class="sub" style="width:40%">${esc(k)}</td><td>${kSafe(v)}</td></tr>`).join('')}</table></div></div>
  <div class="panel"><h3>Projeye ait kalite dosyaları</h3><div class="flow" style="flex-direction:column;align-items:stretch">${chain.map(([t, c]) => `<span>${esc(t)}<br>${c.map(x => `<a href="${kHref(x, P)}">${esc(K.BY[x].no || x)}</a>`).join(' · ')}</span>`).join('')}</div></div></div>
  ${(P.tests || []).length ? `<h2>Kabul ölçütleri ve testler</h2>${kTblRaw(['No', 'Ölçüt / test', 'Hedef / doğrulanan gereksinim'], P.tests)}` : ''}
  <h2>Form kayıtları <span class="tcount">${K.R.length}</span></h2>${extRecs(K.R)}
  ${rest.length ? `<h2>Projeye ait diğer dokümanlar (${rest.length})</h2><div class="cards">${rest.map(i => kCard(K, i, P)).join('')}</div>` : ''}`;
}
function viewExt(){
  const K = S.ext; if (!K) return shell('', `<h1>Belgeler açılamadı</h1><p class="lede">${esc(S.extErr)}</p><p><button class="btn" id="extre">Yeniden dene</button></p>`), q('#extre').onclick = startExt;
  const [h, qs] = location.hash.replace(/^#\/?/, '').split('?'), [p, sub, arg, arg2] = h.split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } }), P = K.P[0];
  const code = p !== 'kalite' ? '' : sub === 'i' ? arg : sub === 'proje' ? arg2 : '', it = K.BY[code], rec = it && K.R.find(r => r.code === code && r.id === +new URLSearchParams(qs || '').get('r'));
  const html = p !== 'kalite' ? extHome(K, P) : sub === 'belgeler' ? kysDocs(K) : sub === 'm' ? kysModule(K, arg) : code ? kysItem(K, code, sub === 'proje' ? P : null) : sub === 'proje' ? extProject(K, P) : extHome(K, P);
  const recs = it && it.kind === 'form' ? K.R.filter(r => r.code === code) : [];
  shell(p !== 'kalite' || !sub ? 'kalite' : sub === 'proje' ? 'kalite/proje/' + P.id : sub === 'belgeler' ? 'kalite/belgeler' : '', `<div class="kys">${html}${recs.length ? `<div class="noprint"><h2>Doldurulmuş kayıtlar <span class="tcount">${recs.length}</span></h2>${extRecs(recs)}</div>` : ''}</div>`);
  q('#kdq') && (q('#kdq').oninput = e => { kysQ = e.target.value.trim(); q('#kdtb').innerHTML = kysDocsRows(K); });
  q('#kfm') && (q('#kfm').onclick = e => { const m = e.target.dataset.v; if (m) { kysMode = m; viewExt(); } });
  const sheet = q('#ksheet'); if (!sheet) return;
  if (rec) { kysFill(sheet, rec.v || {}); const no = q('.krno', sheet); if (no) no.value = rec.record_no || ''; q('#kfm') && (q('#kfm').hidden = true); }
  else qa('[data-auto]', sheet).forEach(x => { x.value = ''; });   // boş şablonda bugünün tarihi / kalite sorumlusu imza gibi görünmesin
  qa('.kradd, .krdel, .kkarne', sheet).forEach(b => { const w = b.closest('p') || b; w.remove(); });
  qa('input, select, textarea', sheet).forEach(x => { x.disabled = true; if (x.placeholder) x.placeholder = ''; });
  kysRecalc(); kGrowAll();
}
function viewKysUpload(){
  let P = null;
  shell('kalite', `<p><a href="#/kalite">← Kalite Panosu</a></p><div class="pagehead"><div><h1>Belge içeriğini yükle</h1><p class="lede">Kalite belgelerinin içeriği (kys_icerik.json) veritabanında tutulur, depoda bulunmaz. Yüklenen dosya önceki içeriğin yerine geçer; doldurulmuş form kayıtları, listelere eklenen satırlar ve projelerin kendi belgeleri etkilenmez.</p></div></div>
  <section class="panel"><form id="kuf" class="fs plain" novalidate><label class="f">İçerik dosyası (.json)<input type="file" name="f" accept=".json,application/json"></label><p id="kuinfo" class="note"></p><p><button class="btn primary" disabled>Yükle</button></p></form></section>`);
  const f = q('#kuf'), info = q('#kuinfo'), btn = f.querySelector('button');
  f.elements.f.onchange = async () => { P = null; btn.disabled = true; const file = f.elements.f.files[0]; if (!file) return (info.textContent = '');
    try { const o = JSON.parse(await file.text()); if (!o || typeof o.meta !== 'object' || !Array.isArray(o.modules) || !o.modules.length || o.modules.some(m => !/^[a-z0-9-]+$/.test(m.id || '') || !Array.isArray(m.items))
        || [...o.modules.flatMap(m => m.items), ...(o.extra || []).map(x => x.item || {})].some(i => !/^ACR-[A-Z]{2}-[A-Z]{2}-[0-9]{2}$/.test(i.code || '') || !KYS_KN[i.kind])) throw 0;
      const n = o.modules.reduce((a, m) => a + m.items.length, 0) + (o.extra || []).length; P = { meta:o.meta, modules:o.modules, extra:o.extra || [] };
      info.textContent = `${o.modules.length} süreç, ${n} belge · ${Math.round(file.size / 1024)} KB · ${o.meta.docNo || ''} Rev ${o.meta.rev || ''} ${o.meta.date || ''}`; btn.disabled = false; }
    catch { info.textContent = 'Dosya okunamadı ya da biçimi tanınmadı.'; } };
  f.onsubmit = e => { e.preventDefault(); if (!P) return; return busy(e, async () => { const { data, error } = await sb.rpc('kys_import', { p:P }); if (error) return toast(dbErr(error), true);
    S.kys = null; toast(`${data} belge yüklendi`); location.hash = '#/kalite'; }); };
}

// erişilebilirlik ve form ortak davranışı
// çekmece Esc ile kapanır, odak düğmeye döner
document.addEventListener('keydown', e => { const sd = q('#side.open'); if (e.key === 'Escape' && sd) { sd.classList.remove('open'); const m = q('#menu'); m.setAttribute('aria-expanded', 'false'); m.focus(); } });
// zorunlu alanlar etikette * ile işaretlenir; form başına tek açıklama satırı
const reqLabel = x => [...(x.closest('label') || { childNodes: [] }).childNodes].map(n => n.nodeType === 3 ? n.textContent : n.classList?.contains('lt') ? n.firstChild.textContent : '').join(' ').trim() || x.name || '';
let reqT = 0;
// uzun listeler ekranı doldurur, başlık kutu içinde yapışkan kalır (geniş ekran); telefonda sayfa kayar
const fitLists = () => qa('#tbl,#stbl,#rtbl,#ptbl,#coltbl').forEach(el => { el.style.maxHeight = innerWidth > 820 ? Math.max(320, innerHeight - el.getBoundingClientRect().top - scrollY - 16) + 'px' : ''; });
addEventListener('resize', fitLists);
new MutationObserver(() => { if (reqT) return; reqT = setTimeout(() => { reqT = 0; fitLists();
  qa('label.f:not([data-rq])').forEach(l => { const c = l.querySelector('[required]'); if (!c) return; l.dataset.rq = '1'; const t = [...l.childNodes].find(n => n.nodeType === 3 && n.textContent.trim()), m = document.createElement('span'); m.className = 'req'; m.setAttribute('aria-hidden', 'true'); m.title = 'Zorunlu alan'; m.textContent = ' *';
    // label.f dikey flex: * ayrı öğe olursa kendi satırına düşüp girişi aşağı iter; metinle tek span'de tutulur
    if (t) { const w = document.createElement('span'); w.className = 'lt'; t.replaceWith(w); w.append(t, m); } else l.prepend(m);
    const f = l.closest('form'); if (f) { if (!f.querySelector('.reqnote')) f.insertAdjacentHTML('afterbegin', '<p class="reqnote noprint"><span class="req">*</span> Zorunlu alan</p>'); } }); }, 30); }).observe(document.body, { childList: true, subtree: true });
// zorunlu alan boşsa gönderim durur; alanlar işaretlenir, üstte hata özeti çıkar (kendi doğrulaması olan [data-e] formlar hariç)
document.addEventListener('submit', e => { const f = e.target; if (!f.querySelector || f.querySelector('[data-e]')) return;
  qa('.errsum', f).forEach(x => x.remove()); qa('[aria-invalid=true]', f).forEach(x => x.removeAttribute('aria-invalid'));
  const bad = qa('[required]', f).filter(x => !x.matches(':disabled') && x.offsetParent && x.type !== 'checkbox' && x.type !== 'radio' && !String(x.value).trim()); if (!bad.length) return;
  e.preventDefault(); e.stopImmediatePropagation(); bad.forEach(x => x.setAttribute('aria-invalid', 'true'));
  f.insertAdjacentHTML('afterbegin', `<div class="errsum" role="alert">${bad.length} zorunlu alan boş: ${esc(bad.map(reqLabel).join(', '))}</div>`); bad[0].focus(); }, true);
// tarayıcı doğrulaması açık kalır (tür, min, pattern); balon yerine aynı hata özeti gösterilir (novalidate'li formlar yukarıdaki submit yoluyla)
let invT = 0;
document.addEventListener('invalid', e => { const f = e.target.form; if (!f || f.querySelector('[data-e]')) return; e.preventDefault(); if (invT) return;
  invT = setTimeout(() => { invT = 0; qa('.errsum', f).forEach(x => x.remove()); qa('[aria-invalid=true]', f).forEach(x => x.removeAttribute('aria-invalid'));
    const bad = qa('input:invalid,select:invalid,textarea:invalid', f).filter(x => !x.matches(':disabled')); if (!bad.length) return; bad.forEach(x => x.setAttribute('aria-invalid', 'true'));
    const empty = bad.filter(x => x.validity.valueMissing), other = bad.filter(x => !x.validity.valueMissing);
    f.insertAdjacentHTML('afterbegin', `<div class="errsum" role="alert">${[empty.length ? `${empty.length} zorunlu alan boş: ${esc(empty.map(reqLabel).join(', '))}` : '', ...other.map(x => `${esc(reqLabel(x))}: ${esc(x.validationMessage)}`)].filter(Boolean).join('<br>')}</div>`); bad[0].focus(); }, 0); }, true);
document.addEventListener('input', e => { if (e.target.getAttribute && e.target.getAttribute('aria-invalid') === 'true' && String(e.target.value).trim() && !e.target.closest('[data-e]')) e.target.removeAttribute('aria-invalid'); });

boot();
})();
