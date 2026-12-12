import React from 'react';
import { Calendar, MapPin, Ticket, Users } from 'lucide-react';
import { EventCategory, EventItem } from '../api/types';
import { formatLocalDateTime, formatPriceFromPaise } from '../utils/format';

interface EventCardProps {
  event: EventItem;
  onBookClick: (event: EventItem) => void;
}

const CATEGORY_STYLES: Record<EventCategory, string> = {
  CONCERT: 'bg-violet-100 text-violet-800',
  CONFERENCE: 'bg-sky-100 text-sky-800',
  SPORTS: 'bg-emerald-100 text-emerald-800',
  THEATRE: 'bg-amber-100 text-amber-800',
  OTHER: 'bg-slate-100 text-slate-700',
};

export const EventCard: React.FC<EventCardProps> = ({ event, onBookClick }) => {
  const isSoldOut = event.soldOut || event.seatsAvailable <= 0;
  const isStarted = event.started;
  const isUnavailable = isSoldOut || isStarted;
  const isLowStock = !isUnavailable && event.seatsAvailable <= 5;

  const buttonText = isStarted ? 'Event Started' : isSoldOut ? 'Sold Out' : 'Book Tickets';
  const disabledReason = isStarted
    ? 'This event has already started'
    : isSoldOut
      ? 'This event is sold out'
      : undefined;

  return (
    <article className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${CATEGORY_STYLES[event.category]}`}
          >
            {event.category}
          </span>
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-600">
            {event.eventCode}
          </span>
        </div>

        <h3 className="mt-3 text-lg font-bold leading-snug text-slate-900 group-hover:text-indigo-700 transition-colors">
          {event.name}
        </h3>

        <dl className="mt-4 space-y-2 text-sm text-slate-600">
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <dd>{event.venue}</dd>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <dd>{formatLocalDateTime(event.startsAt)}</dd>
          </div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <dd className="flex flex-wrap items-center gap-2">
              <span>
                {event.seatsAvailable} / {event.totalSeats} seats left
              </span>
              {isLowStock && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                  Only {event.seatsAvailable} left!
                </span>
              )}
              {isSoldOut && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
                  Sold out
                </span>
              )}
              {isStarted && (
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700">
                  Started
                </span>
              )}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
        <div>
          <span className="block text-xs font-medium uppercase tracking-wide text-slate-400">
            Price / ticket
          </span>
          <span className="text-lg font-extrabold text-slate-900">
            {formatPriceFromPaise(event.ticketPrice)}
          </span>
        </div>

        <button
          type="button"
          disabled={isUnavailable}
          title={disabledReason}
          aria-label={disabledReason ? `${buttonText}: ${disabledReason}` : `Book ${event.name}`}
          onClick={() => onBookClick(event)}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 ${
            isUnavailable
              ? 'cursor-not-allowed bg-slate-100 text-slate-400'
              : 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700'
          }`}
        >
          <Ticket className="h-4 w-4" aria-hidden="true" />
          {buttonText}
        </button>
      </div>
    </article>
  );
};
