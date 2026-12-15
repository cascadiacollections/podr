import { render, screen } from '@testing-library/preact';

import { ErrorBoundary } from '../ErrorBoundary';

// Create an error-throwing component for testing
const ErrorThrowingComponent = ({ shouldThrow = true }: { shouldThrow?: boolean }) => {
  if (shouldThrow) {
    throw new Error('Test error');
  }
  return <div>No Error</div>;
};

/** Throws whatever it is given, including null and undefined. */
const ThrowValue = ({ value }: { value: unknown }): never => {
  throw value;
};

// Silence console errors during tests
const originalConsoleError = console.error;
beforeAll(() => {
  console.error = jest.fn() as jest.Mock;
});
afterAll(() => {
  console.error = originalConsoleError;
});

describe('ErrorBoundary', () => {
  test('renders children when no error occurs', () => {
    const { container } = render(
      <ErrorBoundary>
        <div>Test Content</div>
      </ErrorBoundary>
    );

    expect(screen.getByText('Test Content')).toBeInTheDocument();
    expect(container).toMatchSnapshot();
  });

  test('renders fallback UI when an error occurs', () => {
    const { container } = render(
      <ErrorBoundary>
        <ErrorThrowingComponent />
      </ErrorBoundary>
    );

    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByText('Please refresh the page to try again.')).toBeInTheDocument();
    expect(screen.getByText('Error Details')).toBeInTheDocument();
    expect(container).toMatchSnapshot();
  });

  test('renders custom fallback when provided', () => {
    const { container } = render(
      <ErrorBoundary fallback={<div>Custom Error UI</div>}>
        <ErrorThrowingComponent />
      </ErrorBoundary>
    );

    expect(screen.getByText('Custom Error UI')).toBeInTheDocument();
    expect(container).toMatchSnapshot();
  });

  test('renders the fallback when a component throws a string or null', () => {
    const { unmount } = render(
      <ErrorBoundary>
        <ThrowValue value="feed failed" />
      </ErrorBoundary>
    );

    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByText('feed failed')).toBeInTheDocument();
    unmount();

    render(
      <ErrorBoundary>
        <ThrowValue value={null} />
      </ErrorBoundary>
    );

    expect(screen.getByText('Unknown error')).toBeInTheDocument();
  });

  test('reports a non-Error throw without reading a missing message', () => {
    const gtag = window.gtag as jest.Mock;
    gtag.mockClear();

    render(
      <ErrorBoundary>
        <ThrowValue value={undefined} />
      </ErrorBoundary>
    );

    expect(gtag).toHaveBeenCalledWith(
      'event',
      'exception',
      expect.objectContaining({
        description: 'error_boundary_Unknown error',
        fatal: false,
      })
    );
  });

  test('reports the failure through the shared analytics reporter', () => {
    const gtag = window.gtag as jest.Mock;
    gtag.mockClear();

    render(
      <ErrorBoundary>
        <ErrorThrowingComponent />
      </ErrorBoundary>
    );

    expect(gtag).toHaveBeenCalledWith(
      'event',
      'exception',
      expect.objectContaining({
        description: 'error_boundary_Test error',
        fatal: false,
      })
    );
  });
});
