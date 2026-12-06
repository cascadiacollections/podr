import { mountPage } from '../mountPage';

describe('mountPage', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  test('replaces the prerendered document instead of rendering beside it', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<header class="app-bar"><h1>Podr</h1></header><main class="app-main"><p>Static</p></main><footer>Links</footer>';
    document.body.appendChild(root);

    mountPage(
      root,
      <div>
        <header>
          <h1>Podr</h1>
        </header>
        <main>App</main>
      </div>
    );

    expect(root.querySelectorAll('h1')).toHaveLength(1);
    expect(root.querySelectorAll('main')).toHaveLength(1);
    expect(root.querySelector('footer')).toBeNull();
    expect(root.textContent).not.toContain('Static');
    expect(root.querySelector('main')?.textContent).toBe('App');
  });
});
