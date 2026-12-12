import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, PlusCircle, Trash2, X } from 'lucide-react';
import { ApiError } from '../api/client';
import {
  addEventSeats,
  createEvent,
  deleteEvent,
  listEvents,
  updateEvent,
} from '../api/events';
import { EventCategory, EventItem } from '../api/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../context/ToastContext';
import {
  formatLocalDateTime,
  formatPriceFromPaise,
  localInputToUtcIso,
  utcIsoToLocalInput,
} from '../utils/format';

const CATEGORIES: EventCategory[] = ['CONCERT', 'CONFERENCE', 'SPORTS', 'THEATRE', 'OTHER'];

interface EventFormState {
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAtLocal: string;
  priceRupees: string;
  totalSeats: string;
}

const INITIAL_FORM: EventFormState = {
  eventCode: '',
  name: '',
  venue: '',
  category: 'CONCERT',
  startsAtLocal: '',
  priceRupees: '999',
  totalSeats: '100',
};

function validateEventForm(form: EventFormState, requireFuture = true): Record<string, string> {
  const errors: Record<string, string> = {};
  const code = form.eventCode.trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,20}$/.test(code)) {
    errors.eventCode = 'Code must be 3-20 chars (A-Z, 0-9, or -)';
  }
  if (form.name.trim().length < 2) errors.name = 'Name must be at least 2 characters';
  if (form.venue.trim().length < 2) errors.venue = 'Venue must be at least 2 characters';
  if (!form.startsAtLocal) {
    errors.startsAtLocal = 'Start date & time is required';
  } else if (requireFuture && new Date(form.startsAtLocal).getTime() <= Date.now()) {
    errors.startsAtLocal = 'Start date & time must be in the future';
  }
  const price = Number(form.priceRupees);
  if (Number.isNaN(price) || price < 0) {
    errors.priceRupees = 'Price must be 0 or greater';
  }
  const seats = Number(form.totalSeats);
  if (!Number.isInteger(seats) || seats < 1 || seats > 100000) {
    errors.totalSeats = 'Total seats must be a whole number (1 - 100,000)';
  }
  return errors;
}

export const AdminPage: React.FC = () => {
  const { showToast } = useToast();

  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Create form state
  const [createForm, setCreateForm] = useState<EventFormState>(INITIAL_FORM);
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});
  const [createServerError, setCreateServerError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Edit modal state
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [editForm, setEditForm] = useState<EventFormState>(INITIAL_FORM);
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [editServerError, setEditServerError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Add seats modal state
  const [seatsEvent, setSeatsEvent] = useState<EventItem | null>(null);
  const [seatsToAdd, setSeatsToAdd] = useState('25');
  const [seatsError, setSeatsError] = useState<string | null>(null);
  const [addingSeats, setAddingSeats] = useState(false);

  // Delete dialog state
  const [deletingEvent, setDeletingEvent] = useState<EventItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAllEvents = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await listEvents({ includePast: true, pageSize: 50 });
      setEvents(res.events);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Failed to load events.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllEvents();
  }, [loadAllEvents]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateServerError(null);
    const errs = validateEventForm(createForm, true);
    setCreateErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setCreating(true);
    try {
      const { event } = await createEvent({
        eventCode: createForm.eventCode.trim().toUpperCase(),
        name: createForm.name.trim(),
        venue: createForm.venue.trim(),
        category: createForm.category,
        startsAt: localInputToUtcIso(createForm.startsAtLocal),
        ticketPrice: Math.round(Number(createForm.priceRupees) * 100),
        totalSeats: Number(createForm.totalSeats),
      });
      showToast(`Created event "${event.name}" (${event.eventCode})`);
      setCreateForm(INITIAL_FORM);
      void loadAllEvents();
    } catch (err) {
      setCreateServerError(err instanceof ApiError ? err.message : 'Failed to create event.');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (evt: EventItem) => {
    setEditingEvent(evt);
    setEditForm({
      eventCode: evt.eventCode,
      name: evt.name,
      venue: evt.venue,
      category: evt.category,
      startsAtLocal: utcIsoToLocalInput(evt.startsAt),
      priceRupees: String(evt.ticketPrice / 100),
      totalSeats: String(evt.totalSeats),
    });
    setEditErrors({});
    setEditServerError(null);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEvent) return;
    setEditServerError(null);
    const errs = validateEventForm(editForm, !editingEvent.started);
    setEditErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSavingEdit(true);
    try {
      const payload = {
        eventCode: editForm.eventCode.trim().toUpperCase(),
        name: editForm.name.trim(),
        venue: editForm.venue.trim(),
        category: editForm.category,
        ticketPrice: Math.round(Number(editForm.priceRupees) * 100),
        totalSeats: Number(editForm.totalSeats),
        ...(editingEvent.started ? {} : { startsAt: localInputToUtcIso(editForm.startsAtLocal) }),
      };
      const { event } = await updateEvent(editingEvent.id, payload);
      showToast(`Updated event "${event.name}"`);
      setEditingEvent(null);
      void loadAllEvents();
    } catch (err) {
      setEditServerError(err instanceof ApiError ? err.message : 'Failed to update event.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAddSeatsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seatsEvent) return;
    const count = Number(seatsToAdd);
    if (!Number.isInteger(count) || count < 1 || count > 100000) {
      setSeatsError('Seats must be a whole number between 1 and 100,000');
      return;
    }
    setAddingSeats(true);
    setSeatsError(null);
    try {
      const { event } = await addEventSeats(seatsEvent.id, count);
      showToast(`Added ${count} seats to "${event.name}". Available: ${event.seatsAvailable}`);
      setSeatsEvent(null);
      void loadAllEvents();
    } catch (err) {
      setSeatsError(err instanceof ApiError ? err.message : 'Failed to add seats.');
    } finally {
      setAddingSeats(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingEvent || deleting) return;
    setDeleting(true);
    try {
      const res = await deleteEvent(deletingEvent.id);
      showToast(
        `Deleted "${deletingEvent.name}". Cancelled ${res.cancelledBookingsCount} active booking(s).`,
      );
      setDeletingEvent(null);
      void loadAllEvents();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to delete event.', 'error');
      setDeletingEvent(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Admin Panel</h1>
        <p className="mt-1 text-sm text-slate-600">
          Create new events, adjust pricing or capacity, add seats, and manage active listings.
        </p>
      </div>

      {/* Create Event Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <PlusCircle className="h-5 w-5 text-indigo-600" />
          Create New Event
        </h2>

        <form onSubmit={handleCreateSubmit} noValidate className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {createServerError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 sm:col-span-2 lg:col-span-3"
            >
              {createServerError}
            </div>
          )}

          <div>
            <label htmlFor="create-code" className="block text-xs font-semibold text-slate-600">
              Event Code
            </label>
            <input
              id="create-code"
              type="text"
              placeholder="ROCK-2027"
              value={createForm.eventCode}
              onChange={(e) => setCreateForm({ ...createForm, eventCode: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
            {createErrors.eventCode && (
              <p className="mt-1 text-xs text-rose-600">{createErrors.eventCode}</p>
            )}
          </div>

          <div>
            <label htmlFor="create-name" className="block text-xs font-semibold text-slate-600">
              Event Name
            </label>
            <input
              id="create-name"
              type="text"
              placeholder="Acoustic Night Live"
              value={createForm.name}
              onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
            {createErrors.name && <p className="mt-1 text-xs text-rose-600">{createErrors.name}</p>}
          </div>

          <div>
            <label htmlFor="create-venue" className="block text-xs font-semibold text-slate-600">
              Venue
            </label>
            <input
              id="create-venue"
              type="text"
              placeholder="Grand Auditorium, Bengaluru"
              value={createForm.venue}
              onChange={(e) => setCreateForm({ ...createForm, venue: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
            {createErrors.venue && (
              <p className="mt-1 text-xs text-rose-600">{createErrors.venue}</p>
            )}
          </div>

          <div>
            <label htmlFor="create-category" className="block text-xs font-semibold text-slate-600">
              Category
            </label>
            <select
              id="create-category"
              value={createForm.category}
              onChange={(e) =>
                setCreateForm({ ...createForm, category: e.target.value as EventCategory })
              }
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="create-starts" className="block text-xs font-semibold text-slate-600">
              Date &amp; Time (Local)
            </label>
            <input
              id="create-starts"
              type="datetime-local"
              value={createForm.startsAtLocal}
              onChange={(e) => setCreateForm({ ...createForm, startsAtLocal: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
            {createErrors.startsAtLocal && (
              <p className="mt-1 text-xs text-rose-600">{createErrors.startsAtLocal}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="create-price" className="block text-xs font-semibold text-slate-600">
                Price (&#8377;)
              </label>
              <input
                id="create-price"
                type="number"
                min={0}
                step="0.01"
                value={createForm.priceRupees}
                onChange={(e) => setCreateForm({ ...createForm, priceRupees: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
              {createErrors.priceRupees && (
                <p className="mt-1 text-xs text-rose-600">{createErrors.priceRupees}</p>
              )}
            </div>
            <div>
              <label htmlFor="create-seats" className="block text-xs font-semibold text-slate-600">
                Total Seats
              </label>
              <input
                id="create-seats"
                type="number"
                min={1}
                value={createForm.totalSeats}
                onChange={(e) => setCreateForm({ ...createForm, totalSeats: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
              {createErrors.totalSeats && (
                <p className="mt-1 text-xs text-rose-600">{createErrors.totalSeats}</p>
              )}
            </div>
          </div>

          <div className="flex justify-end sm:col-span-2 lg:col-span-3">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {creating ? 'Creating...' : 'Create Event'}
            </button>
          </div>
        </form>
      </section>

      {/* Admin Events Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-bold text-slate-900">All Events ({events.length})</h2>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading events...</div>
        ) : loadError ? (
          <div className="p-8 text-center text-sm text-rose-600">{loadError}</div>
        ) : events.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No events created yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Starts At</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Seats</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                      {evt.eventCode}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{evt.name}</p>
                      <p className="text-xs text-slate-500">
                        {evt.category} &bull; {evt.venue}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {formatLocalDateTime(evt.startsAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">
                      {formatPriceFromPaise(evt.ticketPrice)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                      {evt.seatsAvailable} / {evt.totalSeats}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {evt.started ? (
                        <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                          Started
                        </span>
                      ) : evt.soldOut ? (
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                          Sold Out
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                          Upcoming
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(evt)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={evt.started}
                          onClick={() => {
                            setSeatsEvent(evt);
                            setSeatsToAdd('25');
                            setSeatsError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Seats
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingEvent(evt)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Edit Event Modal */}
      {editingEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-event-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 id="edit-event-title" className="text-lg font-bold text-slate-900">
                Edit Event: {editingEvent.eventCode}
              </h2>
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                aria-label="Close edit modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {editServerError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 sm:col-span-2"
                >
                  {editServerError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600">Event Code</label>
                <input
                  type="text"
                  value={editForm.eventCode}
                  onChange={(e) => setEditForm({ ...editForm, eventCode: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase"
                />
                {editErrors.eventCode && (
                  <p className="mt-1 text-xs text-rose-600">{editErrors.eventCode}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600">Category</label>
                <select
                  value={editForm.category}
                  onChange={(e) =>
                    setEditForm({ ...editForm, category: e.target.value as EventCategory })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600">Name</label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                {editErrors.name && <p className="mt-1 text-xs text-rose-600">{editErrors.name}</p>}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600">Venue</label>
                <input
                  type="text"
                  value={editForm.venue}
                  onChange={(e) => setEditForm({ ...editForm, venue: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                {editErrors.venue && (
                  <p className="mt-1 text-xs text-rose-600">{editErrors.venue}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600">
                  Date &amp; Time (Local){' '}
                  {editingEvent.started && '(locked because event has started)'}
                </label>
                <input
                  type="datetime-local"
                  disabled={editingEvent.started}
                  value={editForm.startsAtLocal}
                  onChange={(e) => setEditForm({ ...editForm, startsAtLocal: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-100"
                />
                {editErrors.startsAtLocal && (
                  <p className="mt-1 text-xs text-rose-600">{editErrors.startsAtLocal}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600">Price (&#8377;)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editForm.priceRupees}
                  onChange={(e) => setEditForm({ ...editForm, priceRupees: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                {editErrors.priceRupees && (
                  <p className="mt-1 text-xs text-rose-600">{editErrors.priceRupees}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600">Total Seats</label>
                <input
                  type="number"
                  min={1}
                  value={editForm.totalSeats}
                  onChange={(e) => setEditForm({ ...editForm, totalSeats: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                {editErrors.totalSeats && (
                  <p className="mt-1 text-xs text-rose-600">{editErrors.totalSeats}</p>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setEditingEvent(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Seats Modal */}
      {seatsEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-seats-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 id="add-seats-title" className="text-lg font-bold text-slate-900">
                Add Seats
              </h2>
              <button
                type="button"
                onClick={() => setSeatsEvent(null)}
                aria-label="Close add seats modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              {seatsEvent.name} ({seatsEvent.seatsAvailable} / {seatsEvent.totalSeats} seats)
            </p>
            <form onSubmit={handleAddSeatsSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="add-seats-input" className="block text-xs font-semibold text-slate-600">
                  Additional Seats
                </label>
                <input
                  id="add-seats-input"
                  type="number"
                  min={1}
                  max={100000}
                  value={seatsToAdd}
                  onChange={(e) => setSeatsToAdd(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                {seatsError && <p className="mt-1 text-xs text-rose-600">{seatsError}</p>}
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSeatsEvent(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingSeats}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {addingSeats ? 'Adding...' : 'Add Seats'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(deletingEvent)}
        title="Delete Event"
        description={
          deletingEvent
            ? `Are you sure you want to delete "${deletingEvent.name}" (${deletingEvent.eventCode})? All confirmed bookings for this event will be automatically cancelled.`
            : ''
        }
        confirmLabel="Yes, Delete Event"
        cancelLabel="Keep Event"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingEvent(null)}
      />
    </div>
  );
};
