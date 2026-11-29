import { useState } from 'react';
import { Check, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

function InstallGuideModal({
  isIOS,
  onClose,
}: {
  isIOS: boolean;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="راهنمای نصب اپلیکیشن LexiCore"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0C0F11]/65 backdrop-blur-xs"
    >
      <div
        dir="rtl"
        className="w-full max-w-[400px] rounded-2xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[#14171A] dark:text-white font-fa">
              نصب LexiCore روی صفحه اصلی
            </h3>
            <p className="text-xs text-[#636B73] dark:text-[#98A2AC] font-fa leading-5">
              پس از نصب، برنامه مانند یک اپلیکیشن بومی و کاملاً آفلاین بدون نیاز به اینترنت اجرا می‌شود.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن راهنمای نصب"
            className="min-h-[36px] min-w-[36px] -mt-1 -ml-1 flex items-center justify-center rounded-xl text-[#636B73] hover:bg-[#F3F0E8] dark:hover:bg-[#1E252B] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="space-y-3 text-xs text-[#2A3036] dark:text-[#D9E0E6] font-fa leading-6">
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-[#0F5C4D]/10 dark:bg-emerald-500/15 text-[#0F5C4D] dark:text-emerald-300 font-bold flex items-center justify-center shrink-0">
                ۱
              </span>
              <span>
                در مرورگر Safari روی دکمه‌ی اشتراک‌گذاری{' '}
                <Share className="inline w-3.5 h-3.5 text-[#0F5C4D] dark:text-emerald-400 mx-0.5" />{' '}
                در نوار پایین بزنید.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-[#0F5C4D]/10 dark:bg-emerald-500/15 text-[#0F5C4D] dark:text-emerald-300 font-bold flex items-center justify-center shrink-0">
                ۲
              </span>
              <span>
                گزینه‌ی{' '}
                <strong className="font-en" dir="ltr">
                  Add to Home Screen
                </strong>{' '}
                را انتخاب کنید.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-[#0F5C4D]/10 dark:bg-emerald-500/15 text-[#0F5C4D] dark:text-emerald-300 font-bold flex items-center justify-center shrink-0">
                ۳
              </span>
              <span>
                روی <strong className="font-en">Add</strong> بزنید تا آیکون LexiCore به صفحه اصلی گوشی اضافه شود.
              </span>
            </li>
          </ol>
        ) : (
          <ol className="space-y-3 text-xs text-[#2A3036] dark:text-[#D9E0E6] font-fa leading-6">
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-[#0F5C4D]/10 dark:bg-emerald-500/15 text-[#0F5C4D] dark:text-emerald-300 font-bold flex items-center justify-center shrink-0">
                ۱
              </span>
              <span>
                در مرورگر Chrome یا Edge (موبایل یا دسکتاپ) منوی مرورگر یا آیکون نصب در نوار آدرس را باز کنید.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-[#0F5C4D]/10 dark:bg-emerald-500/15 text-[#0F5C4D] dark:text-emerald-300 font-bold flex items-center justify-center shrink-0">
                ۲
              </span>
              <span>
                گزینه‌ی{' '}
                <strong className="font-en" dir="ltr">
                  Install app / Add to Home screen
                </strong>{' '}
                را انتخاب و تأیید کنید.
              </span>
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[42px] rounded-xl bg-[#0F5C4D] hover:bg-[#0B483C] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold font-fa transition-colors"
        >
          متوجه شدم
        </button>
      </div>
    </div>
  );
}

/**
 * Compact header install button shown when native Chromium prompt is available or on iOS Safari.
 */
export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else if (isIOS) {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="نصب اپلیکیشن آفلاین LexiCore"
        dir="rtl"
        className="min-h-[38px] px-3 rounded-xl bg-[#0F5C4D]/10 dark:bg-emerald-500/15 hover:bg-[#0F5C4D]/18 dark:hover:bg-emerald-500/25 text-[#0F5C4D] dark:text-emerald-300 text-xs font-semibold font-fa inline-flex items-center gap-1.5 whitespace-nowrap transition-colors shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">نصب اپ</span>
      </button>

      {showGuide && <InstallGuideModal isIOS={isIOS} onClose={() => setShowGuide(false)} />}
    </>
  );
}

/**
 * Settings Preferences row for PWA installation & offline capability.
 */
export function PWAInstallRow() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <div className="p-4 flex items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#0F5C4D]/10 dark:bg-emerald-500/15 flex items-center justify-center text-[#0F5C4D] dark:text-emerald-400 shrink-0">
            {isInstalled ? <Check className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
          </div>
          <div>
            <div className="text-sm font-bold text-[#14171A] dark:text-white font-fa">
              اپلیکیشن آفلاین (PWA)
            </div>
            <div className="text-xs text-[#6B727A] dark:text-[#8E98A2] font-fa leading-5 mt-0.5">
              {isInstalled
                ? 'نصب‌شده روی دستگاه · همه‌ی لغات و مرورها بدون اینترنت کار می‌کنند.'
                : 'نصب روی صفحه اصلی برای دسترسی سریع و استفاده‌ی کامل بدون اینترنت'}
            </div>
          </div>
        </div>

        {!isInstalled && (
          <button
            type="button"
            onClick={() => void handleAction()}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#0F5C4D] hover:bg-[#0B483C] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold font-fa inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>{isInstallable ? 'نصب اپلیکیشن' : 'راهنمای نصب'}</span>
          </button>
        )}
      </div>

      {showGuide && <InstallGuideModal isIOS={isIOS} onClose={() => setShowGuide(false)} />}
    </>
  );
}

/**
 * Non-intrusive offline indicator banner shown only when the browser goes offline.
 */
export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      dir="rtl"
      className="bg-[#FAF5E8] dark:bg-amber-950/50 border-b border-amber-300/60 dark:border-amber-800/60 px-4 py-2 text-center"
    >
      <div className="max-w-5xl mx-auto inline-flex items-center justify-center gap-2 text-xs font-medium text-[#7C4A03] dark:text-amber-200 font-fa">
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span>حالت آفلاین فعال است — همه‌ی لغات، مرورها و یادداشت‌ها محلی ذخیره می‌شوند.</span>
      </div>
    </div>
  );
}
