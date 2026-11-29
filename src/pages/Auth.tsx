import { useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { nhost, signInGoogle } from '../lib/nhost';
import { useStore } from '../lib/store';
import { Button, ErrorMessage } from '../components/ui';

function TakaContributionArt({ label }: { label: string }) {
  return (
    <div className="auth-hero-art" aria-hidden="true">
      <svg viewBox="0 0 560 350" fill="none" xmlns="http://www.w3.org/2000/svg" className="auth-taka-svg">
        {/* Top-left tilted Taka note behind left hand */}
        <g transform="translate(122 122) rotate(-22)">
          <rect x="0" y="0" width="92" height="48" rx="5" className="taka-outline-soft" />
          <rect x="6" y="6" width="80" height="36" rx="3" className="taka-outline-thin" />
          <circle cx="18" cy="24" r="2.5" className="taka-dot" />
          <circle cx="74" cy="24" r="2.5" className="taka-dot" />
          <text x="46" y="32" textAnchor="middle" className="taka-symbol-sm">৳</text>
        </g>

        {/* Top-right tilted Taka note */}
        <g transform="translate(274 54) rotate(16)">
          <rect x="0" y="0" width="92" height="48" rx="5" className="taka-outline-soft" />
          <rect x="6" y="6" width="80" height="36" rx="3" className="taka-outline-thin" />
          <circle cx="18" cy="24" r="2.5" className="taka-dot" />
          <circle cx="74" cy="24" r="2.5" className="taka-dot" />
          <text x="46" y="32" textAnchor="middle" className="taka-symbol-sm">৳</text>
        </g>

        {/* Middle-right tilted Taka note */}
        <g transform="translate(358 114) rotate(12)">
          <rect x="0" y="0" width="94" height="50" rx="5" className="taka-outline-soft" />
          <rect x="6" y="6" width="82" height="38" rx="3" className="taka-outline-thin" />
          <circle cx="18" cy="25" r="2.5" className="taka-dot" />
          <circle cx="76" cy="25" r="2.5" className="taka-dot" />
          <text x="47" y="33" textAnchor="middle" className="taka-symbol-sm">৳</text>
        </g>

        {/* Top-left hand + Taka coin in palm */}
        <path
          d="M150 18 C158 42, 148 72, 160 94 C168 108, 198 130, 214 136 C221 139, 226 132, 219 125 L196 104 M219 125 L241 138 C248 142, 253 134, 245 127 L212 99 M245 127 L256 131 C263 133, 267 125, 259 118 L224 88 M259 118 L262 115 C268 110, 264 101, 256 96 L228 75 C236 70, 244 65, 241 57 C238 50, 224 54, 212 60 C198 48, 191 30, 188 10"
          className="taka-outline"
        />
        <g transform="translate(186 74)">
          <circle cx="0" cy="0" r="26" className="taka-outline-soft" />
          <circle cx="0" cy="0" r="20" className="taka-outline-dashed" />
          <text x="0" y="9" textAnchor="middle" className="taka-symbol-md">৳</text>
        </g>

        {/* Middle-left reaching hand */}
        <path
          d="M68 134 C98 134, 128 130, 154 138 C168 143, 176 152, 168 159 C160 165, 144 159, 134 155 C146 167, 174 184, 180 192 C185 199, 178 206, 169 201 L139 182 M169 201 L174 208 C179 214, 171 221, 162 215 L132 193 M162 215 C165 220, 158 227, 149 221 L121 200 M149 221 C148 227, 139 230, 130 223 C114 210, 96 194, 66 190"
          className="taka-outline"
        />

        {/* Top-right reaching hand */}
        <path
          d="M342 12 C338 38, 316 60, 304 82 C298 93, 305 100, 314 93 L330 78 C320 94, 305 114, 302 124 C299 132, 308 137, 316 129 L338 102 M316 129 C312 138, 321 143, 329 134 L350 108 M329 134 C327 142, 336 146, 344 137 L362 113 M344 137 C345 143, 354 145, 360 135 C370 118, 378 92, 376 64 C375 46, 382 28, 390 12"
          className="taka-outline"
        />

        {/* Middle-right hand offering banknote */}
        <path
          d="M494 88 C474 108, 464 138, 446 160 C434 174, 412 178, 398 172 C392 169, 394 158, 404 156 L424 152 M426 94 C416 90, 408 98, 412 110 L418 138 C410 134, 402 140, 406 151 L412 166 M438 108 C429 104, 422 112, 425 124 L432 150"
          className="taka-outline"
        />

        {/* Bottom-left coin & cupped hand */}
        <g transform="translate(168 268)">
          <circle cx="0" cy="0" r="35" className="taka-outline-soft" />
          <circle cx="0" cy="0" r="27" className="taka-outline-dashed" />
          <text x="0" y="12" textAnchor="middle" className="taka-symbol-lg">৳</text>
        </g>
        <path
          d="M118 340 C134 318, 152 306, 176 296 C190 290, 200 278, 206 264 C210 254, 219 258, 215 269 L204 292 M208 258 C214 246, 224 250, 220 263 L208 296 M218 268 C224 259, 232 264, 226 277 C218 296, 204 312, 184 322 C170 329, 160 336, 154 344"
          className="taka-outline"
        />

        {/* Bottom-right large coin cradled by two hands */}
        <g transform="translate(422 268)">
          <circle cx="0" cy="0" r="36" className="taka-outline-soft" />
          <circle cx="0" cy="0" r="28" className="taka-outline-dashed" />
          <text x="0" y="12" textAnchor="middle" className="taka-symbol-lg">৳</text>
        </g>
        <path
          d="M392 342 C388 320, 376 300, 372 278 C369 260, 374 240, 384 226 C390 218, 398 224, 392 236 C386 248, 384 264, 390 280 C396 290, 408 298, 412 310 M454 342 C458 320, 470 300, 474 278 C477 260, 472 240, 462 226 C456 218, 448 224, 454 236 C460 248, 462 264, 456 280 C450 290, 438 298, 434 310"
          className="taka-outline"
        />

        {/* Central 3D Kollyan Fund Box */}
        <g transform="translate(224 160)">
          <polygon points="0,0 44,58 44,172 0,152" className="taka-box-shade" />
          <polygon points="0,0 88,0 132,58 44,58" className="taka-outline-soft" />
          <polygon points="34,18 82,18 92,32 44,32" className="taka-slot" />
          <rect x="44" y="58" width="88" height="114" className="taka-outline-soft" />
          <rect x="52" y="92" width="72" height="36" rx="4" className="taka-outline-thin" />
          <text x="88" y="116" textAnchor="middle" className="taka-box-text">{label}</text>
        </g>
      </svg>
    </div>
  );
}

export function Auth() {
  const { t, enterDemo, error: authError } = useStore();
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  return <main className="auth-page"><div className="auth-aside"><div className="brand"><span className="brand-mark">k<span>•</span></span><span>Kollyan Fund</span></div><TakaContributionArt label={t('FUND', 'তহবিল')}/><h1>{t('Your family’s fund, together.', 'আপনার পরিবারের তহবিল, একসাথে।')}</h1><p>{t('Track contributions, shared expenses and important files in your group.', 'চাঁদা, যৌথ খরচ ও গুরুত্বপূর্ণ ফাইল আপনার গ্রুপে রাখুন।')}</p><span className="auth-trust-line"><ShieldCheck size={16}/>{t('Google-verified access · Private family ledger', 'Google যাচাইকৃত প্রবেশ · পারিবারিক গোপন হিসাব')}</span></div><div className="auth-main"><div className="auth-form"><button className="text-button" onClick={enterDemo}><ArrowLeft size={15}/>{t('Explore the demo', 'ডেমো দেখুন')}</button><div><div className="eyebrow">KOLLYAN FUND</div><h2>{t('Welcome to your fund', 'আপনার তহবিলে স্বাগতম')}</h2><p className="muted">{t('Use your Google account to sign in or join for the first time.', 'সাইন ইন বা প্রথমবার যোগ দিতে আপনার Google অ্যাকাউন্ট ব্যবহার করুন।')}</p></div>{!nhost && <div className="notice">{t('Nhost is not configured. Follow nhost/README.md to connect the project.', 'Nhost সংযোগের জন্য nhost/README.md অনুসরণ করুন।')}</div>}{(error || authError) && <ErrorMessage error={error || authError!}/>}<Button disabled={busy || !nhost} onClick={async () => { setBusy(true); setError(''); try { await signInGoogle(); } catch (e) { setError((e as Error).message); setBusy(false); } }}>{busy ? t('Opening Google…', 'Google খোলা হচ্ছে…') : t('Continue with Google', 'Google দিয়ে চালিয়ে যান')}</Button><p className="muted">{t('Group access is granted by invitation or admin approval.', 'আমন্ত্রণ বা অ্যাডমিনের অনুমোদনে গ্রুপে প্রবেশ করা যাবে।')}</p></div></div></main>;
}
