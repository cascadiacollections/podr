import { render, screen } from '@testing-library/preact';

import { PrivacyPolicy } from '../PrivacyPolicy';

describe('PrivacyPolicy', () => {
  test('covers what AdSense requires of a privacy policy', () => {
    render(<PrivacyPolicy />);

    expect(screen.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeInTheDocument();
    expect(screen.getByText(/G-19Z3SPSJPY/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Advertising' })).toBeInTheDocument();
    expect(screen.getByText(/Third-party vendors and ad networks/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Google Ads Settings' })).toHaveAttribute(
      'href',
      'https://adssettings.google.com'
    );
    expect(screen.getByRole('link', { name: 'kevin@cascadiacollections.com' })).toHaveAttribute(
      'href',
      'mailto:kevin@cascadiacollections.com'
    );
  });

  test('describes Google Analytics cookies, the processor, and regional consent', () => {
    render(<PrivacyPolicy />);

    const policy = screen.getByRole('main');

    expect(policy).toHaveTextContent('Last updated December 9, 2026');
    expect(policy).toHaveTextContent('Google processes it on our behalf as a processor');
    expect(policy).toHaveTextContent('_ga');
    expect(policy).toHaveTextContent('_ga_19Z3SPSJPY');
    expect(policy).toHaveTextContent(
      'In the EEA, the UK and Switzerland, consent for analytics and advertising storage is denied by default'
    );
    expect(policy).toHaveTextContent('Elsewhere it is granted by default');
    expect(policy).toHaveTextContent('Google Analytics opt-out add-on');
    expect(policy).not.toHaveTextContent('stay off for every visitor');
    expect(screen.getByRole('link', { name: 'data processing terms' })).toHaveAttribute(
      'href',
      'https://business.safety.google/adsprocessorterms/'
    );
    expect(screen.getByRole('link', { name: 'Google Analytics opt-out add-on' })).toHaveAttribute(
      'href',
      'https://tools.google.com/dlpage/gaoptout'
    );
  });

  test('discloses the search API and what analytics events contain', () => {
    render(<PrivacyPolicy />);

    expect(screen.getByRole('heading', { name: 'Search and podcast lookups' })).toBeInTheDocument();
    expect(screen.getByText(/Cloudflare Workers/)).toBeInTheDocument();
    expect(screen.getByText(/not what you searched for/)).toBeInTheDocument();
  });

  test('names the page in the tab title', () => {
    render(<PrivacyPolicy />);

    expect(document.title).toBe('Privacy policy · Podr');
  });

  test('links back to the privacy policy from its own footer', () => {
    render(<PrivacyPolicy />);

    expect(screen.getByRole('contentinfo')).toContainElement(
      screen.getByRole('link', { name: 'Privacy policy' })
    );
  });
});
