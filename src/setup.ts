/** Standalone booth setup page — HTML BODY ONLY. The parent route wraps layout/theme/auth. */

import { BOOTH_THEME_OPTIONS, type BoothThemeId } from './themes'
import { brandLogoUrl, commissionDefaultNote, linqEligible, type BoothSettings } from './settings'
import { parseBooths } from './booths'

function esc(v: string): string {
  return String(v || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function checked(v: boolean): string {
  return v ? 'checked' : ''
}

function text(label: string, name: string, value: string, extra = ''): string {
  return `<label class="field"><span>${esc(label)}</span><input class="input" name="${esc(name)}" value="${esc(value)}" ${extra} /></label>`
}

function flag(label: string, name: string, on: boolean, extra = ''): string {
  return `<label class="field" style="flex-direction:row;align-items:center;gap:8px">
        <input type="checkbox" name="${esc(name)}" value="1" ${checked(on)} ${extra} />
        <span>${esc(label)}</span>
      </label>`
}

function password(label: string, name: string, saved: boolean, clearName: string, clearLabel: string): string {
  return `<label class="field"><span>${esc(label)}${saved ? ' — saved' : ''}</span>
        <input class="input" type="password" name="${esc(name)}" value="" autocomplete="new-password" />
      </label>
      ${flag(clearLabel, clearName, false)}`
}

function boothFieldset(b: ReturnType<typeof parseBooths>[number], i: number): string {
  const plain = b.labelTemplate === 'plain'
  const optional = i > 0
  return `<fieldset style="min-width:0;border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:0 0 12px">
        <legend style="font-weight:800;padding:0 6px">Booth ${i + 1}${optional ? ' (optional)' : ''}</legend>
        <input type="hidden" name="booth_${i}_id" value="${esc(b.id)}" />
        <input type="hidden" name="booth_${i}_labelSentinel" value="1" />
        <label class="field"><span>Name${optional ? ' — leave blank to disable' : ''}</span>
          <input class="input" name="booth_${i}_name" value="${esc(b.name)}" ${optional ? '' : 'required'} />
        </label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <label class="field"><span>Vendor # (label)</span>
            <input class="input" name="booth_${i}_vendor" value="${esc(b.labelVendorCode)}" />
          </label>
          <label class="field"><span>Booth # (label)</span>
            <input class="input" name="booth_${i}_code" value="${esc(b.labelBoothCode)}" />
          </label>
        </div>
        <label class="field"><span>Commission % — blank = unset, 0 = zero commission</span>
          <input class="input" name="booth_${i}_commission" value="${esc(String(b.commissionPercent ?? ''))}" placeholder="0–100" inputmode="decimal" />
        </label>
        <label class="field"><span>Booth rent $/month — blank = not set, 0 = rent free</span>
          <input class="input" name="booth_${i}_rent" value="${esc(String(b.monthlyRentDollars ?? ''))}" placeholder="0.00" inputmode="decimal" />
        </label>
        <label class="field" style="flex-direction:row;align-items:center;gap:8px;margin-bottom:0">
          <input type="checkbox" name="booth_${i}_plainLabel" value="1" ${checked(plain)} />
          <span>Plain label (vendor # top-left, description center, price bottom-left — no SKU)</span>
        </label>
      </fieldset>`
}

export function setupPage(s: BoothSettings, notice?: string): string {
  const firstRun = !s.setupComplete
  const eligible = linqEligible(s)
  const logo = brandLogoUrl(s)
  const theme = (s.theme || 'default') as BoothThemeId

  const body = `
    <h1 class="h1">Booth setup</h1>
    <p class="sub">Name your booth, set the label look, and add credentials when you're ready. Nothing here touches inventory, and nothing is sent anywhere from this page.</p>
    ${firstRun ? `<div class="alert alert-info" role="status"><strong>Welcome!</strong> Everything on this page is optional except the booth name. Save when you're happy, or skip and finish later from Settings.</div>` : ''}
    ${notice ? `<div class="alert alert-info" role="status">${esc(notice)}</div>` : ''}
    <form method="post" action="/admin/settings" enctype="multipart/form-data">
      <input type="hidden" name="profileForm" value="1"><h2 style="font-size:1rem;margin:16px 0 8px">Booth profile</h2>
      <label class="field"><span>Booth / site name</span>
        <input class="input" name="siteName" value="${esc(s.siteName)}" required />
      </label>
      <label class="field"><span>Tagline (public header)</span>
        <input class="input" name="tagline" value="${esc(s.tagline)}" />
      </label>

      <h2 style="font-size:1rem;margin:16px 0 8px">Contact</h2>
      <label class="field"><span>Inquire phone (Text to inquire)</span>
        <input class="input" name="inquirePhone" inputmode="tel" placeholder="5551234567" value="${esc(s.inquirePhone)}" />
      </label>
      <label class="field"><span>Pickup note under the inquire button</span>
        <input class="input" name="pickupNote" value="${esc(s.pickupNote)}" />
      </label>

      <h2 style="font-size:1rem;margin:16px 0 8px">Reporting &amp; features</h2>
      <label class="field"><span>Reporting start month</span>
        <input class="input" type="month" name="startMonth" value="${esc(s.startMonth || '')}" />
      </label>
      ${flag('Rent is deducted from payouts', 'rentDeducted', s.rentDeducted)}
      ${flag('Public gallery enabled', 'galleryEnabled', s.galleryEnabled)}
      <p class="hint">Rent starts in this month. Leave blank to exclude rent.</p>

      <h2 style="font-size:1rem;margin:16px 0 8px">Logo / app icon</h2>
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">
        <img id="logo-preview" src="${esc(logo)}" alt="Logo" width="64" height="64" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:1px solid var(--line)" />
        <div>
          <strong style="font-size:.9rem;display:block">Current icon</strong>
          <span class="hint">Updates the navbar, favicon, and home-screen icon. Compressed on upload.</span>
        </div>
      </div>
      <label class="field"><span>Upload new logo / icon (any size image)</span>
        <input class="input" type="file" id="logo-file-input" name="logo" accept="image/*" />
      </label>
      ${flag('Remove the uploaded logo (fall back to the built-in icon)', 'clearLogo', false)}

      <h2 style="font-size:1rem;margin:16px 0 8px">Booths</h2>
      <p class="hint" style="margin:0 0 10px">Up to 3 booths. Extra booths are optional — leave the name blank to disable a row. Changing a booth number updates new labels, including reprints; choosing a booth for printing never moves inventory.</p>
      <p class="hint" style="margin:0 0 10px">${esc(commissionDefaultNote())}</p>
      ${parseBooths(s.booths)
        .map((b,i)=>i===0?boothFieldset(b,i):'').join('')}
      <details><summary>Additional locations</summary>${parseBooths(s.booths).slice(1).map((b,i)=>boothFieldset(b,i+1)).join('')}</details>

      <h2 style="font-size:1rem;margin:16px 0 8px">App color theme</h2>
      <p class="hint" style="margin:0 0 10px">Applies to the app and public gallery.</p>
      <input type="hidden" name="theme" id="theme-input" value="${esc(theme)}" />
      <div class="theme-picker" role="radiogroup" aria-label="App color theme">
        ${BOOTH_THEME_OPTIONS.map((opt) => {
          const sel = theme === opt.id
          const strip = `linear-gradient(90deg,${opt.dots.join(',')})`
          return `<button type="button" class="theme-card${sel ? ' theme-card-current' : ''}" data-theme-id="${esc(opt.id)}" aria-pressed="${sel ? 'true' : 'false'}" style="border-color:${sel ? 'var(--brand)' : 'var(--line)'}">
            <span class="theme-card-name">${esc(opt.name)}</span>
            <span class="theme-card-dots" aria-hidden="true">
              ${opt.dots.map((c) => `<span style="background:${c}"></span>`).join('')}
            </span>
            <span class="theme-card-strip" style="background:${strip}"></span>
          </button>`
        }).join('')}
      </div>
      <style>
      .theme-picker { display: grid; gap: 10px; margin: 0 0 16px; }
      .theme-card {
        display: grid; gap: 8px; text-align: left; width: 100%; padding: 12px 14px;
        border-radius: 14px; border: 2px solid var(--line); background: var(--card);
        cursor: pointer; box-shadow: var(--shadow);
      }
      .theme-card-current { box-shadow: 0 0 0 1px var(--brand); }
      .theme-card-name { font-weight: 800; font-size: .95rem; color: var(--ink); }
      .theme-card-dots { display: flex; gap: 6px; }
      .theme-card-dots span { width: 18px; height: 18px; border-radius: 999px; border: 1px solid var(--line); }
      .theme-card-strip { height: 8px; border-radius: 999px; }
      </style>
      <script>
      (function(){
        var hidden = document.getElementById('theme-input');
        var cards = document.querySelectorAll('.theme-card');
        cards.forEach(function(card){
          card.addEventListener('click', function(){
            var id = card.getAttribute('data-theme-id');
            if (!id || !hidden) return;
            hidden.value = id;
            cards.forEach(function(c){
              var on = c === card;
              c.classList.toggle('theme-card-current', on);
              c.setAttribute('aria-pressed', on ? 'true' : 'false');
              c.style.borderColor = on ? 'var(--brand)' : 'var(--line)';
            });
          });
        });
      })();
      </script>
      <script>
      (function(){
        var inp = document.getElementById('logo-file-input');
        if (!inp) return;
        inp.addEventListener('change', async function(e){
          var file = e.target.files[0];
          if (!file) return;
          try {
            var img = new Image();
            img.src = URL.createObjectURL(file);
            await new Promise(function(res, rej){ img.onload = res; img.onerror = rej; });
            var max = 512;
            var w = img.width, h = img.height;
            if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
            else if (h > max) { w = Math.round(w * max / h); h = max; }
            var c = document.createElement('canvas');
            c.width = w; c.height = h;
            var ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            var prev = document.getElementById('logo-preview');
            if (prev) prev.src = c.toDataURL('image/png');
            var blob = await new Promise(function(r){ c.toBlob(r, 'image/png', 0.9); });
            if (blob) {
              var dt = new DataTransfer();
              dt.items.add(new File([blob], 'logo.png', { type: 'image/png' }));
              inp.files = dt.files;
            }
          } catch(err) {
            console.warn('Logo preview/compress fallback', err);
          }
        });
      })();
      </script>

      <details class="adv" style="border:1px solid var(--line);border-radius:12px;padding:0;margin:16px 0">
        <summary style="font-weight:800;padding:12px 14px;cursor:pointer">Advanced Settings · connections and backup</summary>
        <div style="padding:0 14px 14px">
          ${flag('GoAntiquing sold-item sync enabled', 'gaEnabled', s.gaEnabled)}
          <label class="field"><span>GoAntiquing dealer ID (separate from label vendor)</span>
            <input class="input" name="gaDealerId" value="${esc(s.gaDealerId)}" />
          </label>
          <label class="field"><span>GoAntiquing shop name (exact)</span>
            <input class="input" name="gaShop" value="${esc(s.gaShop)}" />
          </label>
          ${password('GoAntiquing password (leave blank to keep current)', 'gaPassword', !!s.gaPassword, 'clearGaPassword', 'Clear saved GoAntiquing password')}
          ${password('Second booth GoAntiquing password (leave blank to keep current)', 'secondGaPassword', !!s.secondGaPassword, 'clearSecondGaPassword', 'Clear saved second-booth password')}

          <h2 style="font-size:1rem;margin:16px 0 8px">Linq messaging</h2>
          ${eligible
            ? flag('Allow read-only Linq verification (no texts)', 'linqEnabled', s.linqEnabled)
            : `<div class="hint" style="margin:0 0 8px">Save the token, owner phone and sending line to unlock verification. Hobby is not approved for automated outbound alerts.</div>
          <label class="field" style="flex-direction:row;align-items:center;gap:8px;opacity:.6">
            <input type="checkbox" name="linqEnabled" value="1" ${checked(s.linqEnabled)} disabled />
            <span>Allow read-only Linq verification (no texts)</span>
          </label>`}
          ${password('Linq API token (leave blank to keep current)', 'linqToken', !!s.linqToken, 'clearLinqToken', 'Clear saved Linq token')}
          <label class="field"><span>Owner phone (private)</span>
            <input class="input" name="linqPhone" inputmode="tel" value="${esc(s.linqPhone)}" />
          </label>
          <label class="field"><span>Linq sending line (+country code and number)</span>
            <input class="input" name="linqSender" value="${esc(s.linqSender)}" />
          </label>
          <label class="field"><span>Linq chat ID (optional)</span>
            <input class="input" name="linqChat" value="${esc(s.linqChat)}" />
          </label>

          <h2 style="font-size:1rem;margin:16px 0 8px">More admin tools</h2>
          <a class="btn btn-secondary btn-block" href="/admin/more">Push notifications &amp; more settings</a>
          <a class="btn btn-secondary btn-block" style="margin-top:8px" href="/admin/backups">Back up records and photos</a>
        </div>
      </details>

      <button class="btn btn-primary btn-lg btn-block" type="submit" name="action" value="save">Save setup</button>
      <button class="btn btn-secondary btn-lg btn-block" type="submit" name="action" value="skip" formnovalidate style="margin-top:8px">${firstRun ? 'Skip setup for now' : 'Save without changes'}</button>
    </form>
  `
  return body
}