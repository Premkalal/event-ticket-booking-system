import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, RefreshCw, Sparkles } from 'lucide-react';
import { ApiError } from '../api/client';
import { listEvents, searchEvents } from '../api/events';
import { BookingItem, EventCategory, EventItem, PaginationMeta } from '../api/types';
import { BookingModal } from '../components/BookingModal';
import { EventCard } from '../components/EventCard';
import { EventFilterState, SearchFilterBar } from '../components/SearchFilterBar';
import { useToast } from '../context/ToastContext';
import { useDebounce } from '../hooks/useDebounce';

const PAGE_SIZE = 9;

const EMPTY_FILTERS: EventFilterState = {
  name: '',
  venue: '',
  category: '',
  dateFrom: '',
  dateTo: '',
  minPriceRupees: '',
  maxPriceRupees: '',
};

function readFiltersFromParams(sp: URLSearchParams): EventFilterState {
  return {
    name: sp.get('name') ?? '',
    venue: sp.get('venue') ?? '',
    category: (sp.get('category') as EventCategory | null) ?? '',
    dateFrom: sp.get('dateFrom') ?? '',
    dateTo: sp.get('dateTo') ?? '',
    minPriceRupees: sp.get('minPrice') ?? '',
    maxPriceRupees: sp.get('maxPrice') ?? '',
  };
}

export const DashboardPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();

  const [filters, setFilters] = useState<EventFilterState>(() =>
    readFiltersFromParams(searchParams),
  );
  const [page, setPage] = useState<number>(() => {
    const raw = Number.parseInt(searchParams.get('page') ?? '1', 10);
    return Number.isNaN(raw) || raw < 1 ? 1 : raw;
  });

  const debouncedFilters = useDebounce(filters, 300);

  const [events, setEvents] = useState<EventItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);

  const hasActiveSearch = useMemo(
    () => Object.values(debouncedFilters).some((v) => v.trim() !== ''),
    [debouncedFilters],
  );

  // Reflect active filters and page into the URL query string.
  useEffect(() => {
    const next = new URLSearchParams();
    if (debouncedFilters.name.trim()) next.set('name', debouncedFilters.name.trim());
    if (debouncedFilters.venue.trim()) next.set('venue', debouncedFilters.venue.trim());
    if (debouncedFilters.category) next.set('category', debouncedFilters.category);
    if (debouncedFilters.dateFrom) next.set('dateFrom', debouncedFilters.dateFrom);
    if (debouncedFilters.dateTo) next.set('dateTo', debouncedFilters.dateTo);
    if (debouncedFilters.minPriceRupees.trim()) next.set('minPrice', debouncedFilters.minPriceRupees.trim());
    if (debouncedFilters.maxPriceRupees.trim()) next.set('maxPrice', debouncedFilters.maxPriceRupees.trim());
    if (page > 1) next.set('page', String(page));
    setSearchParams(next, { replace: true });
  }, [debouncedFilters, page, setSearchParams]);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (hasActiveSearch) {
        const minPaise =
          debouncedFilters.minPriceRupees.trim() !== ''
            ? Math.round(Number(debouncedFilters.minPriceRupees) * 100)
            : undefined;
        const maxPaise =
          debouncedFilters.maxPriceRupees.trim() !== ''
            ? Math.round(Number(debouncedFilters.maxPriceRupees) * 100)
            : undefined;

        const dateFromIso = debouncedFilters.dateFrom
          ? new Date(`${debouncedFilters.dateFrom}T00:00:00`).toISOString()
          : undefined;
        const dateToIso = debouncedFilters.dateTo
          ? new Date(`${debouncedFilters.dateTo}T23:59:59.999`).toISOString()
          : undefined;

        const res = await searchEvents({
          name: debouncedFilters.name,
          venue: debouncedFilters.venue,
          category: debouncedFilters.category,
          dateFrom: dateFromIso,
          dateTo: dateToIso,
          minPrice: minPaise,
          maxPrice: maxPaise,
          page,
          pageSize: PAGE_SIZE,
        });
        setEvents(res.events);
        setPagination(res.pagination);
      } else {
        const res = await listEvents({ page, pageSize: PAGE_SIZE });
        setEvents(res.events);
        setPagination(res.pagination);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Failed to load events. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }, [hasActiveSearch, debouncedFilters, page]);

  useEffect(() => {
    void fetchEvents();
  }, [fetchEvents]);

  const handleFilterChange = (next: EventFilterState) => {
    setFilters(next);
    setPage(1);
  };

  const handleClearFilters = () => {
    setFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const handleBooked = (booking: BookingItem) => {
    setSelectedEvent(null);
    showToast(`Booked ${booking.tickets} ticket(s) for ${booking.event.name}!`);
    setEvents((prev) =>
      prev.map((evt) => {
        if (evt.id !== booking.eventId) return evt;
        const nextAvailable = Math.max(0, evt.seatsAvailable - booking.tickets);
        return {
          ...evt,
          seatsAvailable: nextAvailable,
          soldOut: nextAvailable === 0,
        };
      }),
    );
    void fetchEvents();
  };

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-700 p-8 text-white shadow-md">
        <div className="relative z-10 max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide backdrop-blur-sm">
            <Sparkles className="h-3.5 w-3.5" />
            Upcoming Live Experiences
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Discover &amp; Book Unforgettable Events
          </h1>
          <p className="mt-2 text-sm text-indigo-100 sm:text-base">
            Real-time seat availability, instant confirmation, and transparent pricing across concerts,
            conferences, sports, and theatre.
          </p>
        </div>
      </section>

      <SearchFilterBar
        filters={filters}
        onChange={handleFilterChange}
        onClear={handleClearFilters}
      />

      {loading ? (
        <div
          aria-label="Loading events"
          className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div className="h-5 w-24 rounded bg-slate-200" />
              <div className="mt-4 h-6 w-3/4 rounded bg-slate-200" />
              <div className="mt-4 space-y-2">
                <div className="h-4 w-2/3 rounded bg-slate-100" />
                <div className="h-4 w-1/2 rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      ) : errorMsg ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center"
        >
          <p className="text-sm font-semibold text-rose-800">{errorMsg}</p>
          <button
            type="button"
            onClick={() => void fetchEvents()}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </button>
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <h2 className="text-lg font-bold text-slate-900">
            {hasActiveSearch ? 'No matching events found' : 'No upcoming events available'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {hasActiveSearch
              ? 'Try adjusting or clearing your search filters to see more events.'
              : 'Check back soon for newly scheduled events.'}
          </p>
          {hasActiveSearch && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>
              Showing {events.length} of {pagination.total} upcoming event(s)
            </span>
            {pagination.totalPages > 1 && (
              <span>
                Page {pagination.page} of {pagination.totalPages}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {events.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                onBookClick={(evt) => setSelectedEvent(evt)}
              />
            ))}
          </div>

          {pagination.totalPages > 1 && (
            <nav
              aria-label="Events pagination"
              className="flex items-center justify-center gap-3 pt-2"
            >
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </button>
              <span className="text-sm font-medium text-slate-600">
                Page {pagination.page} / {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </button>
            </nav>
          )}
        </>
      )}

      <BookingModal
        event={selectedEvent}
        onClose={() => setSelectedEvent(null)}
        onBooked={handleBooked}
        onRefreshEvents={() => void fetchEvents()}
      />
    </div>
  );
};
