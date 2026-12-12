import React, { useEffect, useState } from 'react';
import { Minus, Plus, Ticket, X } from 'lucide-react';
import { ApiError } from '../api/client';
import { bookEventTickets } from '../api/bookings';
import { BookingItem, EventItem } from '../api/types';
import { formatLocalDateTime, formatPriceFromPaise } from '../utils/format';

interface BookingModalProps {
  event: EventItem | null;
  onClose: () => void;
  onBooked: (booking: BookingItem) => void;
  onRefreshEvents: () => void;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  event,
  onClose,
  onBooked,
  onRefreshEvents,
}) => {
  const [tickets, setTickets] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setTickets(1);
    setErrorMsg(null);
    setSubmitting(false);
  }, [event]);

  useEffect(() => {
    if (!event) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [event, submitting, onClose]);

  if (!event) return null;

  const maxSeats = Math.max(1, event.seatsAvailable);
  const totalPaise = event.ticketPrice * tickets;

  const decrement = () => setTickets((t) => Math.max(1, t - 1));
  const increment = () => setTickets((t) => Math.min(maxSeats, t + 1));

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const { booking } = await bookEventTickets(event.id, tickets);
      onBooked(booking);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
        onRefreshEvents();
      } else {
        setErrorMsg('Unable to complete booking. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="font-mono text-xs font-semibold text-indigo-600">
              {event.eventCode}
            </span>
            <h2 id="booking-modal-title" className="mt-1 text-xl font-bold text-slate-900">
              Book Tickets
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close booking modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">{event.name}</p>
          <p className="mt-1 text-slate-600">{event.venue}</p>
          <p className="mt-1 text-slate-500">{formatLocalDateTime(event.startsAt)}</p>
          <p className="mt-2 text-xs font-medium text-indigo-700">
            {event.seatsAvailable} seats currently available
          </p>
        </div>

        <form onSubmit={handleConfirm} className="mt-5 space-y-5">
          <div>
            <label
              htmlFor="ticket-quantity-input"
              className="block text-sm font-medium text-slate-700"
            >
              Number of tickets
            </label>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={decrement}
                disabled={tickets <= 1 || submitting}
                aria-label="Decrease tickets"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Minus className="h-4 w-4" />
              </button>

              <input
                id="ticket-quantity-input"
                type="number"
                min={1}
                max={maxSeats}
                value={tickets}
                onChange={(e) => {
                  const val = Number.parseInt(e.target.value, 10);
                  if (Number.isNaN(val)) {
                    setTickets(1);
                  } else {
                    setTickets(Math.min(maxSeats, Math.max(1, val)));
                  }
                }}
                className="w-20 rounded-xl border border-slate-200 px-3 py-2 text-center text-base font-bold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />

              <button
                type="button"
                onClick={increment}
                disabled={tickets >= maxSeats || submitting}
                aria-label="Increase tickets"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3">
            <span className="text-sm font-medium text-indigo-900">
              Total ({tickets} &times; {formatPriceFromPaise(event.ticketPrice)})
            </span>
            <span className="text-lg font-extrabold text-indigo-900" data-testid="booking-total">
              {formatPriceFromPaise(totalPaise)}
            </span>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || event.seatsAvailable <= 0}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Ticket className="h-4 w-4" />
              {submitting ? 'Confirming...' : 'Confirm Booking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
