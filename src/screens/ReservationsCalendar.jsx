import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, Button, IconButton, Badge, Modal, Alert, Spinner, PageHeader } from '../components';
import { api } from '../lib/api.js';
import { useResource } from '../lib/useResource.js';
import { formatStayRange } from '../lib/dates.js';
import { formatBlockRange } from './ReservationDateBlocks.jsx';
import { reservationMoney, reservationStatusMeta, RESERVATION_STATUS, DECORATION_EMOJI, DECORATION_LABEL } from '../lib/reservationLabels.js';
import { useSetPageTitle } from '../lib/pageTitle.jsx';
import s from './screens.module.css';
import t from './ReservationsCalendar.module.css';

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
// Lunes = 0 … domingo = 6 (la semana arranca en lunes).
const weekdayIndex = (date) => (date.getDay() + 6) % 7;

// Estilo del evento por estado (color del punto y de la barra).
const STATUS_CLASS = {
  [RESERVATION_STATUS.PENDING]: t.evPending,
  [RESERVATION_STATUS.VALIDATING_PAYMENT]: t.evValidating,
  [RESERVATION_STATUS.CONFIRMED]: t.evConfirmed,
  [RESERVATION_STATUS.CHECKED_IN]: t.evCheckedIn,
  [RESERVATION_STATUS.CHECKED_OUT]: t.evCheckedOut,
};

const MAX_CHIPS = 3;

// Vista de calendario mensual de las reservas. Cada noche ocupada aparece como un chip en su día;
// al hacer clic se abre un resumen con la opción de ir al detalle completo.
export function ReservationsCalendar() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  useSetPageTitle('Calendario de reservas');

  const today = React.useMemo(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }, []);
  const [cursor, setCursor] = React.useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = React.useState(null);
  const [selectedBlock, setSelectedBlock] = React.useState(null);

  // Rejilla de 6 semanas que arranca el lunes de la semana del día 1 del mes.
  const grid = React.useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = new Date(first);
    start.setDate(first.getDate() - weekdayIndex(first));
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursor]);

  const gridFrom = iso(grid[0]);
  const gridTo = iso(grid[41]);

  const fetcher = React.useCallback(
    () => api.reservationsCalendar({ from: gridFrom, to: gridTo }),
    [gridFrom, gridTo],
  );
  const { data: reservations, loading, error, reload } = useResource(fetcher, [], [gridFrom, gridTo]);

  // Días bloqueados que tocan la rejilla. Van aparte de las reservas: el calendario del panel sí
  // distingue un bloqueo de una reserva (quien consulta disponibilidad no).
  const blocksFetcher = React.useCallback(
    () => api.reservationDateBlocks({ from: gridFrom, to: gridTo }),
    [gridFrom, gridTo],
  );
  const { data: blocks, loading: blocksLoading, reload: reloadBlocks } = useResource(blocksFetcher, [], [gridFrom, gridTo]);
  const reloadAll = () => { reload(); reloadBlocks(); };

  // Reservas que ocupan cada día (check_in <= día < check_out), indexadas por fecha ISO.
  const byDay = React.useMemo(() => {
    const map = {};
    (reservations || []).forEach((r) => {
      grid.forEach((d) => {
        const key = iso(d);
        if (r.check_in_date <= key && key < r.check_out_date) {
          (map[key] ||= []).push(r);
        }
      });
    });
    return map;
  }, [reservations, grid]);

  // Bloqueos de cada día (start_date <= día <= end_date: ambas fechas incluidas).
  const blocksByDay = React.useMemo(() => {
    const map = {};
    (blocks || []).forEach((b) => {
      grid.forEach((d) => {
        const key = iso(d);
        if (b.start_date <= key && key <= b.end_date) {
          (map[key] ||= []).push(b);
        }
      });
    });
    return map;
  }, [blocks, grid]);

  const monthName = MONTHS[cursor.getMonth()];
  const monthLabel = `${monthName[0].toUpperCase()}${monthName.slice(1)} ${cursor.getFullYear()}`;
  const shift = (delta) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + delta, 1));
  const goToday = () => setCursor(new Date(today.getFullYear(), today.getMonth(), 1));

  return (
    <div className={s.page}>
      <PageHeader
        onBack={() => navigate(`/reservations${params.toString() ? `?${params.toString()}` : ''}`)}
        title="Calendario de reservas"
        action={
          <span className={t.headerActions}>
            <Button variant="secondary" size="sm" icon="fas fa-lock" onClick={() => navigate('/reservations/date-blocks')}>Días bloqueados</Button>
            <Button variant="primary" size="sm" icon="fas fa-plus" onClick={() => navigate('/reservations/new')}>Nueva reserva</Button>
          </span>
        }
        menu={[
          { label: 'Actualizar', icon: 'fas fa-rotate-right', disabled: loading || blocksLoading, onClick: reloadAll },
        ]}
      />

      <Card>
        {/* El mes navegable es parte del calendario, no de la cabecera: vive en su tarjeta. */}
        <Card.Header title={monthLabel}
          action={
            <span className={t.monthNav}>
              <IconButton icon="fas fa-chevron-left" variant="light" size="sm" title="Mes anterior" onClick={() => shift(-1)} />
              <Button variant="secondary" size="sm" icon="fas fa-calendar-day" onClick={goToday}>Hoy</Button>
              <IconButton icon="fas fa-chevron-right" variant="light" size="sm" title="Mes siguiente" onClick={() => shift(1)} />
            </span>
          } />
        <Card.Body>
          {error ? (
            <Alert tone="danger" title="No se pudo cargar el calendario">{error}</Alert>
          ) : (
            <div className={t.calendar}>
              {loading && <div className={t.loadingOverlay}><Spinner label="Cargando reservas…" /></div>}
              <div className={t.weekHead}>
                {WEEKDAYS.map((w) => <span key={w} className={t.weekName}>{w}</span>)}
              </div>
              <div className={t.gridBody}>
                {grid.map((d) => {
                  const key = iso(d);
                  const inMonth = d.getMonth() === cursor.getMonth();
                  const isToday = key === iso(today);
                  const events = byDay[key] || [];
                  const dayBlocks = blocksByDay[key] || [];
                  return (
                    <div key={key} className={[t.cell, inMonth ? '' : t.cellOut, dayBlocks.length ? t.cellBlocked : '', isToday ? t.cellToday : ''].filter(Boolean).join(' ')}>
                      <span className={t.dayNum}>{d.getDate()}</span>
                      <div className={t.events}>
                        {/* Bloqueo: candado y motivo. El detalle (unidad y fechas) va en el title al
                            pasar y en un modal al tocar, porque en el teléfono no hay hover. */}
                        {dayBlocks.map((b) => (
                          <button key={`block-${b.id}`} type="button" className={t.blockChip}
                            title={blockTitle(b)} onClick={() => setSelectedBlock(b)}>
                            <i className={`fas fa-lock ${t.blockIcon}`} aria-hidden="true" />
                            <span className={t.blockText}>{b.reason || 'Bloqueado'}</span>
                          </button>
                        ))}
                        {events.slice(0, MAX_CHIPS).map((r) => (
                          <button key={r.id} type="button"
                            className={[t.event, STATUS_CLASS[r.status] || ''].filter(Boolean).join(' ')}
                            title={`${r.holder_user_name} · ${r.rentable_unit_name}${r.has_decoration ? ` · ${DECORATION_LABEL}` : ''}`}
                            onClick={() => setSelected(r)}>
                            <span className={t.eventDot} />
                            <span className={t.eventText}>{r.has_decoration ? `${DECORATION_EMOJI} ` : ''}{r.holder_user_name}</span>
                          </button>
                        ))}
                        {events.length > MAX_CHIPS && (
                          <button type="button" className={t.eventMore} onClick={() => setSelected(events[MAX_CHIPS])}>
                            +{events.length - MAX_CHIPS} más
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className={t.legend}>
            <span className={t.legendItem}><span className={`${t.legendSwatch} ${t.legendBlocked}`} />Día bloqueado (el motivo se ve al pasar o tocar)</span>
            <span className={t.legendItem}><span className={t.legendSwatch} />Reserva</span>
          </div>
        </Card.Body>
      </Card>

      <EventModal reservation={selected} onClose={() => setSelected(null)}
        onOpen={(id) => navigate(`/reservations/${id}`)} />
      <BlockModal block={selectedBlock} onClose={() => setSelectedBlock(null)}
        onManage={() => navigate('/reservations/date-blocks')} />
    </div>
  );
}

const blockUnitLabel = (b) => (b.rentable_unit_id == null ? 'Todas las unidades' : (b.rentable_unit_name || `Unidad ${b.rentable_unit_id}`));
const blockTitle = (b) => ['Día bloqueado', blockUnitLabel(b), b.reason].filter(Boolean).join(' · ');

// Resumen de un bloqueo al tocarlo en el calendario, con acceso a la pantalla que los administra.
function BlockModal({ block, onClose, onManage }) {
  if (!block) return null;
  return (
    <Modal open size="sm" title="Día bloqueado" subtitle={block.reason || 'Sin motivo'} onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cerrar</Button>
        <Button variant="primary" icon="fas fa-lock" onClick={onManage}>Administrar bloqueos</Button>
      </>}>
      <div className={t.modalBody}>
        <div className={t.modalRow}><span className={s.muted}>Noches bloqueadas</span><span>{formatBlockRange(block.start_date, block.end_date)}</span></div>
        <div className={t.modalRow}><span className={s.muted}>Unidad</span>
          {block.rentable_unit_id == null ? <Badge variant="danger">Todas las unidades</Badge> : <strong>{blockUnitLabel(block)}</strong>}
        </div>
        <div className={t.modalRow}><span className={s.muted}>Motivo</span><span>{block.reason || '—'}</span></div>
      </div>
    </Modal>
  );
}

function EventModal({ reservation, onClose, onOpen }) {
  if (!reservation) return null;
  const meta = reservationStatusMeta(reservation.status);
  const services = Number(reservation.services_count) || 0;
  const guests = Number(reservation.guests_count) || 1;

  return (
    <Modal open size="sm"
      title={`${reservation.has_decoration ? `${DECORATION_EMOJI} ` : ''}${reservation.holder_user_name}`}
      subtitle={`Reserva ${reservation.code}${reservation.has_decoration ? ` · ${DECORATION_LABEL}` : ''}`} onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cerrar</Button>
        <Button variant="primary" icon="fas fa-eye" onClick={() => onOpen(reservation.id)}>Ver reserva</Button>
      </>}>
      <div className={t.modalBody}>
        <div className={t.modalRow}><span className={s.muted}>Estado</span><Badge variant={meta.variant}>{meta.label}</Badge></div>
        <div className={t.modalRow}><span className={s.muted}>Unidad</span><strong>{reservation.rentable_unit_name}</strong></div>
        <div className={t.modalRow}><span className={s.muted}>Estadía</span><span>{formatStayRange(reservation.check_in_date, reservation.check_out_date)} · {reservation.nights} {reservation.nights === 1 ? 'noche' : 'noches'}</span></div>
        <div className={t.modalRow}><span className={s.muted}>Personas</span><span>{guests} (titular incluido)</span></div>
        <div className={t.modalRow}><span className={s.muted}>Servicios adicionales</span><span>{services > 0 ? `${services} ${services === 1 ? 'servicio' : 'servicios'}` : 'Sin servicios'}</span></div>
        <div className={t.modalRow}><span className={s.muted}>Total</span><strong>{reservationMoney(reservation.total)}</strong></div>
      </div>
    </Modal>
  );
}
