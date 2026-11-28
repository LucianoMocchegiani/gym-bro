'use client';

import { FormEvent, useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { AdminGrid, Panel } from '@/components/AdminUi';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RequireStaff } from '@/components/RequireStaff';
import { SkeletonForm } from '@/components/Skeleton';
import { ApiClientError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { usePlatformModules } from '@/lib/use-platform-modules';
import {
  disconnectMercadoPagoAccount,
  getMercadoPagoAccount,
  startMercadoPagoOAuth,
  testMercadoPagoAccount,
  upsertMercadoPagoAccount,
} from '@/lib/api/mercadopago';
import type { MercadoPagoAccountStatus } from '@/lib/api/mercadopago';
import { MercadoPagoQrSetup } from './mercado-pago-qr-setup';
import {
  getTenantSettings,
  updateTenantSettings,
} from '@/lib/api/tenant-settings';
import type {
  AccessProvider,
  TenantSettingsDetail,
  WaitlistMode,
} from '@/lib/api/tenant-settings';

const MP_RETURN_ERRORS: Record<string, string> = {
  denied: 'Cancelaste la autorización en Mercado Pago. La cuenta no se conectó.',
  expired:
    'El intento de conexión venció o ya se usó. Tocá «Conectar Mercado Pago» otra vez.',
  exchange:
    'Mercado Pago no aceptó la conexión. Probá de nuevo; si sigue fallando, escribinos.',
};

/**
 * Lee `?mp=connected|error&reason=` (vuelta de «Conectar Mercado Pago») y lo
 * saca de la URL.
 */
function consumeMpReturnParam(): { ok: string | null; error: string | null } {
  const params = new URLSearchParams(window.location.search);
  const result = params.get('mp');
  if (!result) {
    return { ok: null, error: null };
  }
  const reason = params.get('reason') ?? '';
  params.delete('mp');
  params.delete('reason');
  const query = params.toString();
  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}${query ? `?${query}` : ''}`,
  );
  if (result === 'connected') {
    return { ok: 'Cuenta de Mercado Pago conectada.', error: null };
  }
  return {
    ok: null,
    error: MP_RETURN_ERRORS[reason] ?? MP_RETURN_ERRORS.exchange,
  };
}

/**
 * Configuración de operación, pagos y cuenta Mercado Pago del tenant.
 */
export default function ConfigPage() {
  return (
    <RequireStaff>
      <ConfigInner />
    </RequireStaff>
  );
}

function ConfigInner() {
  const { session } = useAuth();
  const platformModules = usePlatformModules(session?.tenantId);
  const hasClubModule = platformModules?.includes('club') === true;
  const [settings, setSettings] = useState<TenantSettingsDetail | null>(null);
  const [accessProvider, setAccessProvider] =
    useState<AccessProvider>('KUATIA');
  const [cancellationHours, setCancellationHours] = useState('24');
  const [waitlistMode, setWaitlistMode] =
    useState<WaitlistMode>('AUTO_ASSIGN');
  const [allowLate, setAllowLate] = useState(false);
  const [debtDays, setDebtDays] = useState('0');
  const [multiEntry, setMultiEntry] = useState(false);
  const [multiMax, setMultiMax] = useState('2');
  const [cashDiscount, setCashDiscount] = useState('0');
  const [transferDiscount, setTransferDiscount] = useState('0');

  const [mp, setMp] = useState<MercadoPagoAccountStatus | null>(null);
  const [accessToken, setAccessToken] = useState('');
  const [publicKey, setPublicKey] = useState('');

  const [loadError, setLoadError] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsOk, setSettingsOk] = useState(false);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);
  const [paymentsOk, setPaymentsOk] = useState(false);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpOk, setMpOk] = useState<string | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [paymentsBusy, setPaymentsBusy] = useState(false);
  const [mpBusy, setMpBusy] = useState(false);
  const [confirmSettings, setConfirmSettings] = useState(false);
  const [confirmMpDisconnect, setConfirmMpDisconnect] = useState(false);

  function applySettings(s: TenantSettingsDetail) {
    setSettings(s);
    setAccessProvider(s.accessProvider);
    setCancellationHours(String(s.reservationCancellationHours));
    setWaitlistMode(s.waitlistMode);
    setAllowLate(s.allowLateSessionEntry);
    setDebtDays(String(s.debtToleranceDays));
    setMultiEntry(s.multiEntryEnabled);
    setMultiMax(String(s.multiEntryMaxPerDay));
    setCashDiscount(String(s.cashDiscountPercent ?? 0));
    setTransferDiscount(String(s.transferDiscountPercent ?? 0));
  }

  useEffect(() => {
    let cancelled = false;
    const mpReturn = consumeMpReturnParam();
    void (async () => {
      if (!cancelled) {
        setMpOk(mpReturn.ok);
        setMpError(mpReturn.error);
      }
      const errors: string[] = [];
      try {
        const s = await getTenantSettings();
        if (!cancelled) {
          applySettings(s);
        }
      } catch (err) {
        errors.push(
          err instanceof ApiClientError
            ? err.message
            : 'No se pudo cargar settings',
        );
      }
      try {
        const account = await getMercadoPagoAccount();
        if (!cancelled) {
          setMp(account);
        }
      } catch (err) {
        errors.push(
          err instanceof ApiClientError
            ? `MP: ${err.message}`
            : 'No se pudo cargar Mercado Pago',
        );
      }
      if (!cancelled) {
        setLoadError(errors.length ? errors.join(' · ') : null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!settings) {
      return;
    }
    const dirty =
      accessProvider !== settings.accessProvider ||
      cancellationHours !== String(settings.reservationCancellationHours) ||
      waitlistMode !== settings.waitlistMode ||
      allowLate !== settings.allowLateSessionEntry ||
      debtDays !== String(settings.debtToleranceDays) ||
      multiEntry !== settings.multiEntryEnabled ||
      multiMax !== String(settings.multiEntryMaxPerDay);
    if (!dirty) {
      // Sin cambios: no pegarle a la API.
      return;
    }
    setConfirmSettings(true);
  }

  async function doSaveSettings() {
    setSettingsBusy(true);
    setSettingsError(null);
    setSettingsOk(false);
    try {
      const updated = await updateTenantSettings({
        accessProvider,
        reservationCancellationHours: Number(cancellationHours),
        waitlistMode,
        allowLateSessionEntry: allowLate,
        debtToleranceDays: Number(debtDays),
        multiEntryEnabled: multiEntry,
        multiEntryMaxPerDay: Number(multiMax),
      });
      setSettings(updated);
      setAccessProvider(updated.accessProvider);
      setCancellationHours(String(updated.reservationCancellationHours));
      setWaitlistMode(updated.waitlistMode);
      setAllowLate(updated.allowLateSessionEntry);
      setDebtDays(String(updated.debtToleranceDays));
      setMultiEntry(updated.multiEntryEnabled);
      setMultiMax(String(updated.multiEntryMaxPerDay));
      setSettingsOk(true);
    } catch (err) {
      setSettingsError(
        err instanceof ApiClientError
          ? err.message
          : 'No se pudo guardar la configuración',
      );
    } finally {
      setSettingsBusy(false);
    }
  }

  async function onSavePayments(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    if (
      cashDiscount === String(settings.cashDiscountPercent ?? 0) &&
      transferDiscount === String(settings.transferDiscountPercent ?? 0)
    ) {
      return;
    }
    setPaymentsBusy(true);
    setPaymentsError(null);
    setPaymentsOk(false);
    try {
      const updated = await updateTenantSettings({
        cashDiscountPercent: Number(cashDiscount),
        transferDiscountPercent: Number(transferDiscount),
      });
      setSettings(updated);
      setCashDiscount(String(updated.cashDiscountPercent ?? 0));
      setTransferDiscount(String(updated.transferDiscountPercent ?? 0));
      setPaymentsOk(true);
    } catch (err) {
      setPaymentsError(
        err instanceof ApiClientError
          ? err.message
          : 'No se pudieron guardar los descuentos de pago',
      );
    } finally {
      setPaymentsBusy(false);
    }
  }

  async function onConnectMp(e: FormEvent) {
    e.preventDefault();
    setMpBusy(true);
    setMpError(null);
    setMpOk(null);
    try {
      const status = await upsertMercadoPagoAccount({
        accessToken: accessToken.trim(),
        publicKey: publicKey.trim(),
        validate: true,
      });
      setMp(status);
      setAccessToken('');
      setPublicKey('');
      setMpOk('Cuenta conectada con token manual.');
    } catch (err) {
      setMpError(
        err instanceof ApiClientError
          ? err.message
          : 'No se pudo conectar Mercado Pago',
      );
    } finally {
      setMpBusy(false);
    }
  }

  async function onStartMpOAuth() {
    setMpBusy(true);
    setMpError(null);
    setMpOk(null);
    try {
      const { authorizationUrl } = await startMercadoPagoOAuth();
      window.location.assign(authorizationUrl);
    } catch (err) {
      setMpError(
        err instanceof ApiClientError
          ? err.message
          : 'No se pudo iniciar la conexión con Mercado Pago',
      );
      setMpBusy(false);
    }
  }

  async function onTestMp() {
    setMpBusy(true);
    setMpError(null);
    setMpOk(null);
    try {
      const result = await testMercadoPagoAccount();
      const refreshed = await getMercadoPagoAccount();
      setMp(refreshed);
      setMpOk(
        result.ok
          ? `Test OK${result.nickname ? ` — ${result.nickname}` : ''}`
          : 'Test falló',
      );
    } catch (err) {
      setMpError(
        err instanceof ApiClientError
          ? err.message
          : 'No se pudo probar la cuenta',
      );
    } finally {
      setMpBusy(false);
    }
  }

  async function doDisconnectMp() {
    setMpBusy(true);
    setMpError(null);
    setMpOk(null);
    try {
      const status = await disconnectMercadoPagoAccount();
      setMp(status);
      setMpOk('Cuenta desconectada.');
    } catch (err) {
      setMpError(
        err instanceof ApiClientError
          ? err.message
          : 'No se pudo desconectar',
      );
    } finally {
      setMpBusy(false);
      setConfirmMpDisconnect(false);
    }
  }

  return (
    <AdminShell title="Config">
      {loadError ? <p className="error">{loadError}</p> : null}
      {!settings && mp === null && !loadError ? (
        <SkeletonForm fields={3} />
      ) : null}

      {settings || mp !== null ? (
        <AdminGrid>
          {settings && hasClubModule ? (
            <Panel title="Operación del club" className="form-panel">
              <form
                className="admin-form"
                onSubmit={(e) => void onSaveSettings(e)}
              >
                <label>
                  Puerta
                  <select
                    value={accessProvider}
                    onChange={(e) =>
                      setAccessProvider(e.target.value as AccessProvider)
                    }
                  >
                    <option value="KUATIA">QR con la app (Kuatia)</option>
                    <option value="ZKTECO">Acceso ZKTeco</option>
                  </select>
                </label>
                <p className="muted small">
                  {accessProvider === 'ZKTECO'
                    ? 'El socio se identifica en el aparato con su número (vínculo en la ficha o DNI). La app no emite credenciales y /puerta no muestra QR.'
                    : 'El socio escanea el QR de /puerta con su credencial en la app.'}
                </p>
                <label>
                  Horas de cancelación de reserva
                  <input
                    type="number"
                    min={0}
                    max={720}
                    value={cancellationHours}
                    onChange={(e) => setCancellationHours(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Modo lista de espera
                  <select
                    value={waitlistMode}
                    onChange={(e) =>
                      setWaitlistMode(e.target.value as WaitlistMode)
                    }
                  >
                    <option value="AUTO_ASSIGN">Auto-asignar</option>
                    <option value="MEMBER_CONFIRM">Confirma afiliado</option>
                    <option value="STAFF_CONFIRM">Confirma staff</option>
                  </select>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={allowLate}
                    onChange={(e) => setAllowLate(e.target.checked)}
                  />
                  Permitir ingreso tardío a sesión
                </label>
                <label>
                  Tolerancia de deuda (días)
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={debtDays}
                    onChange={(e) => setDebtDays(e.target.value)}
                    required
                  />
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={multiEntry}
                    onChange={(e) => setMultiEntry(e.target.checked)}
                  />
                  Multi-ingreso por día
                </label>
                {multiEntry ? (
                  <label>
                    Tope diario de ingresos
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={multiMax}
                      onChange={(e) => setMultiMax(e.target.value)}
                      required
                    />
                  </label>
                ) : null}

                {settingsError ? (
                  <p className="error">{settingsError}</p>
                ) : null}
                {settingsOk ? <p className="ok-msg">Guardado.</p> : null}

                <button
                  type="submit"
                  className="primary"
                  disabled={settingsBusy}
                >
                  {settingsBusy ? 'Guardando…' : 'Guardar operación'}
                </button>
              </form>
            </Panel>
          ) : null}

          {settings ? (
            <Panel title="Pagos y descuentos" className="form-panel">
              <form
                className="admin-form"
                onSubmit={(e) => void onSavePayments(e)}
              >
                <label>
                  Descuento en Caja por pago en efectivo (%)
                  <input
                    type="number"
                    min={0}
                    max={99}
                    step={0.01}
                    value={cashDiscount}
                    onChange={(e) => setCashDiscount(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Descuento en Caja por transferencia (%)
                  <input
                    type="number"
                    min={0}
                    max={99}
                    step={0.01}
                    value={transferDiscount}
                    onChange={(e) => setTransferDiscount(e.target.value)}
                    required
                  />
                </label>
                <p className="muted small">
                  Caja lo precarga según el medio y se puede cambiar en cada
                  venta. 0 = sin descuento.
                </p>
                {paymentsError ? (
                  <p className="error">{paymentsError}</p>
                ) : null}
                {paymentsOk ? <p className="ok-msg">Guardado.</p> : null}
                <button
                  type="submit"
                  className="primary"
                  disabled={paymentsBusy}
                >
                  {paymentsBusy ? 'Guardando…' : 'Guardar pagos'}
                </button>
              </form>
            </Panel>
          ) : null}

          {mp !== null ? (
            <Panel title="Mercado Pago" className="form-panel">
              <p className="muted small">
                {mp.connected
                  ? `${mp.connectionMode === 'OAUTH' ? 'Conectada con Mercado Pago' : 'Conectada con token manual'} · key ${mp.publicKeyMasked ?? '—'} · user ${mp.mpUserId ?? '—'}`
                  : 'Sin cuenta conectada. Tocá «Conectar Mercado Pago», iniciá sesión con la cuenta del gym y autorizá a Faciliter.'}
                {mp.lastValidatedAt
                  ? ` · último test ${new Date(mp.lastValidatedAt).toLocaleString('es-AR')}${mp.lastValidationOk === false ? ' (falló)' : ''}`
                  : ''}
              </p>
              {mp.needsReconnect ? (
                <p className="error">
                  La conexión con Mercado Pago venció o no se pudo renovar.
                  Tocá «Reconectar Mercado Pago».
                </p>
              ) : null}
              {!mp.oauthAvailable ? (
                <p className="muted small">
                  La conexión con un toque no está habilitada en este servidor.
                  Usá la conexión manual.
                </p>
              ) : null}

              {mpError ? <p className="error">{mpError}</p> : null}
              {mpOk ? <p className="ok-msg">{mpOk}</p> : null}

              <div className="form-actions">
                {mp.oauthAvailable ? (
                  <button
                    type="button"
                    className="primary"
                    disabled={mpBusy}
                    onClick={() => void onStartMpOAuth()}
                  >
                    {mpBusy
                      ? 'Procesando…'
                      : mp.connected
                        ? 'Reconectar Mercado Pago'
                        : 'Conectar Mercado Pago'}
                  </button>
                ) : null}
                {mp.connected ? (
                  <>
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={mpBusy}
                      onClick={() => void onTestMp()}
                    >
                      Probar
                    </button>
                    <button
                      type="button"
                      className="btn danger"
                      disabled={mpBusy}
                      onClick={() => setConfirmMpDisconnect(true)}
                    >
                      Desconectar
                    </button>
                  </>
                ) : null}
              </div>
              {mp.connected ? <MercadoPagoQrSetup /> : null}

              <details
                className="advanced-details"
                open={!mp.oauthAvailable}
              >
                <summary>Conexión manual (avanzado)</summary>
                <p className="muted small">
                  Solo si te lo pide soporte: pegá el access token y la public
                  key de producción de tu cuenta MP. Reemplaza la conexión
                  actual.
                </p>
                <form
                  className="admin-form"
                  onSubmit={(e) => void onConnectMp(e)}
                >
                  <label>
                    Access token
                    <input
                      type="password"
                      value={accessToken}
                      onChange={(e) => setAccessToken(e.target.value)}
                      required
                      minLength={10}
                      autoComplete="off"
                    />
                  </label>
                  <label>
                    Public key
                    <input
                      value={publicKey}
                      onChange={(e) => setPublicKey(e.target.value)}
                      required
                      minLength={8}
                      autoComplete="off"
                    />
                  </label>
                  <div className="form-actions">
                    <button type="submit" className="btn ghost" disabled={mpBusy}>
                      {mpBusy ? 'Procesando…' : 'Guardar token manual'}
                    </button>
                  </div>
                </form>
              </details>
            </Panel>
          ) : null}
        </AdminGrid>
      ) : null}

      <ConfirmDialog
        open={confirmSettings}
        title="Guardar cambios"
        description={
          settings && accessProvider !== settings.accessProvider
            ? `¿Confirmás guardar? La puerta pasa a ${accessProvider === 'ZKTECO' ? 'acceso ZKTeco: deja de funcionar el QR de la app' : 'QR con la app (Kuatia): los socios necesitan su credencial'}.`
            : '¿Confirmás guardar la configuración de operación del gym?'
        }
        confirmLabel="Guardar"
        busy={settingsBusy}
        onConfirm={() => {
          setConfirmSettings(false);
          void doSaveSettings();
        }}
        onCancel={() => setConfirmSettings(false)}
      />

      <ConfirmDialog
        open={confirmMpDisconnect}
        title="Desconectar Mercado Pago"
        description="¿Desconectar la cuenta Mercado Pago? Los cobros MP dejan de funcionar hasta conectar otra cuenta. Para quitarle el permiso a Faciliter también en Mercado Pago, hacelo desde tu cuenta MP, en las aplicaciones conectadas."
        confirmLabel="Desconectar"
        tone="danger"
        busy={mpBusy}
        onConfirm={() => void doDisconnectMp()}
        onCancel={() => setConfirmMpDisconnect(false)}
      />
    </AdminShell>
  );
}
