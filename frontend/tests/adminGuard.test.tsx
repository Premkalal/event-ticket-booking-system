import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AppRoutes } from '../src/App';
import { AuthProvider } from '../src/context/AuthContext';
import { ToastProvider } from '../src/context/ToastContext';

const server = setupServer(
  http.get('http://localhost:4000/api/events', () => {
    return HttpResponse.json({
      events: [],
      pagination: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
    });
  }),
);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderAtAdmin() {
  return render(
    <ToastProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </ToastProvider>,
  );
}

describe('Admin route guarding', () => {
  it('should block normal USER from /admin and hide Admin Panel link', () => {
    localStorage.setItem(
      'eventcraft_auth_session',
      JSON.stringify({
        user: {
          id: 'u-1',
          name: 'Normal User',
          email: 'user@example.com',
          role: 'USER',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        token: 'user-jwt',
      }),
    );

    renderAtAdmin();

    expect(screen.getByText(/access restricted/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /admin panel/i })).not.toBeInTheDocument();
  });

  it('should allow ADMIN user to access Admin Panel', async () => {
    localStorage.setItem(
      'eventcraft_auth_session',
      JSON.stringify({
        user: {
          id: 'a-1',
          name: 'System Admin',
          email: 'admin@example.com',
          role: 'ADMIN',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        token: 'admin-jwt',
      }),
    );

    renderAtAdmin();

    expect(await screen.findByRole('heading', { name: /admin panel/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /admin panel/i })).toBeInTheDocument();
  });
});
