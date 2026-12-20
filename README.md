# 🎧 Podr

<div align="center">

[![Node.js CI](https://github.com/cascadiacollections/podr/actions/workflows/node.js.yml/badge.svg)](https://github.com/cascadiacollections/podr/actions/workflows/node.js.yml)
[![Daily Build](https://github.com/cascadiacollections/podr/actions/workflows/daily-build.yml/badge.svg)](https://github.com/cascadiacollections/podr/actions/workflows/daily-build.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/cascadiacollections/podr/badge)](https://scorecard.dev/viewer/?uri=github.com/cascadiacollections/podr)
[![MIT License](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=flat&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Preact](https://img.shields.io/badge/Preact-673AB8?style=flat&logo=preact&logoColor=white)](https://preactjs.com/)

**🎵 A modern, blazing-fast podcast discovery and player for the web**

_Discover trending podcasts, save your favorites, and enjoy a clean listening experience_

[🚀 **Open podrapp.com**](https://podrapp.com) • [📖 Documentation](docs/) • [🐛 Report Bug](../../issues) • [💡 Request Feature](../../issues)

</div>

---

## 🌟 Why Podr?

> **"The fastest way to discover and enjoy podcasts on the web"**

Podr revolutionizes podcast discovery with lightning-fast performance and a beautifully crafted user experience. Built for podcast enthusiasts who demand speed, simplicity, and style.

### 🎯 **Perfect For:**

- 🔍 **Podcast Discovery** - Find trending shows instantly
- ⭐ **Curated Collections** - Save and organize your favorites
- 🚀 **Quick Access** - Zero-delay browsing with offline capabilities
- 📱 **Any Device** - Seamless experience across all screen sizes

## ✨ Features

### 🚀 **Performance First**

- ⚡ **Instant Loading** - Top podcasts data pre-loaded for zero-wait discovery
- 🔄 **Auto-Refresh** - Daily automated builds ensure fresh content
- 📦 **Optimized Bundles** - Lightweight architecture with aggressive caching
- 🛡️ **Rock Solid** - 99.9% uptime with global CDN delivery

### 🎨 **Beautiful Experience**

- 📱 **Responsive Design** - Pixel-perfect on mobile, tablet, and desktop
- 🎨 **Modern UI** - Clean, intuitive interface with smooth animations
- ⚡ **Lightning Search** - Find any podcast in milliseconds
- ⭐ **Smart Favorites** - One-click bookmarking with persistent storage
- 🎬 **Video Podcasts** - Play video episodes in a floating player while browsing Podr

Episodes marked **Video** open with native video controls, including fullscreen where available.
**Minimize video** keeps playback going with compact controls. If your browser supports native
picture-in-picture, use **Picture-in-picture** to watch outside the tab. Some browsers offer PiP
through their own video controls instead; the in-app player works either way.

Podr uses the feed enclosure’s MIME type first. If it is absent or generic, only direct enclosure
URLs ending in `.mp4`, `.m4v`, or `.webm` are treated as video. Playback depends on the browser’s
support for the enclosure’s format and codecs.

### 🛠️ **Developer Ready**

- 🔧 **Modern Stack** - Preact + TypeScript + cutting-edge tooling
- 🧪 **Tested** - `yarn test` runs the suite. Coverage is whatever `yarn test:coverage` prints; there is no 90% gate
- 🔒 **Security First** - CSP headers, HTTPS, and secure dependencies
- 🌐 **PWA Ready** - Offline capabilities and installable experience

## 🛠️ Tech Stack

<table>
<tr>
<td>

**🎨 Frontend**

- [Preact 11](https://preactjs.com/) - UI runtime
- [TypeScript](https://www.typescriptlang.org/) - Type safety
- [Preact Signals](https://preactjs.com/guide/v11/signals/) - State management
- [SCSS](https://sass-lang.com/) + [PostCSS](https://postcss.org/) - Modern styling

</td>
<td>

**⚡ Build & Deploy**

- [Heft](https://rushstack.io/pages/heft/) - Build orchestration
- [Webpack 5](https://webpack.js.org/) - Module bundling
- [GitHub Actions](https://github.com/features/actions) - CI/CD
- [Cloudflare Pages](https://pages.cloudflare.com/) - Edge deployment

</td>
</tr>
<tr>
<td>

**🧪 Testing & Quality**

- [Jest](https://jestjs.io/) - Testing framework
- [Testing Library](https://testing-library.com/) - Component testing
- [ESLint](https://eslint.org/) - Code linting
- [Oxfmt](https://oxc.rs/docs/guide/usage/formatter) - Code formatting

</td>
<td>

**🔧 Developer Experience**

- [Dev Containers](https://containers.dev/) - Consistent environment
- [VS Code](https://code.visualstudio.com/) - Optimized workspace
- [Git Hooks](https://git-scm.com/docs/githooks) - Quality gates
- [TypeScript](https://www.typescriptlang.org/) - IntelliSense

</td>
</tr>
</table>

## 🚀 Quick Start

### 📋 Prerequisites

| Requirement | Version     | Download                            |
| ----------- | ----------- | ----------------------------------- |
| **Node.js** | 26+ LTS     | [nodejs.org](https://nodejs.org/)   |
| **Yarn**    | 1.22+ or 4+ | [yarnpkg.com](https://yarnpkg.com/) |
| **Git**     | 2.0+        | [git-scm.com](https://git-scm.com/) |

### ⚡ Installation

```bash
# 📥 Clone the repository
gh repo clone cascadiacollections/podr
# or using git
git clone https://github.com/cascadiacollections/podr.git

# 📂 Navigate to project directory
cd podr

# 📦 Install dependencies from the committed Yarn lockfile
yarn install --frozen-lockfile

# 🚀 Start development server
yarn start
```

> 🎉 **Success!** Open [http://localhost:9000](http://localhost:9000) to see Podr in action!

## 📋 Development Commands

| Command              | Description                                                   | Usage         |
| -------------------- | ------------------------------------------------------------- | ------------- |
| `yarn start`         | 🔥 Start dev server with hot reload                           | Development   |
| `yarn build`         | 📦 Development build (unminified, includes the debug tooling) | Local testing |
| `yarn build:ci`      | 🚀 Production build, as deployed                              | Deployment    |
| `yarn test`          | 🧪 Run all tests                                              | Validation    |
| `yarn test:watch`    | 👀 Tests in watch mode                                        | Development   |
| `yarn test:coverage` | 📊 Coverage report                                            | Quality check |
| `yarn lint`          | 🔍 Check code quality with ESLint                             | Pre-commit    |
| `yarn lint:fix`      | 🔧 Auto-fix ESLint issues                                     | Cleanup       |

### 🔑 Build-Time Environment Variables

| Variable                    | Description                                                                                                                                                                                                                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PODR_API_BASE_URL`         | Origin of the Podr API service, which also converts episode feeds to JSON through its `/feed` route. Defaults to `https://podr-service.cascadiacollections.workers.dev`; set this at build time to use a self-hosted service. It must be HTTPS, except for `localhost` during development. |
| `PODR_ANALYTICS_PROVIDER`   | Which analytics provider to report to: `none` (default), `umami`, `plausible`, `goatcounter`, or `gtag`. A default build injects no analytics script and reports nothing. See [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md#analytics-without-a-third-party).                                |
| `PODR_ANALYTICS_HOST`       | Origin of your self-hosted analytics instance, e.g. `https://stats.example.org`. Required for `umami`, `plausible`, and `goatcounter`.                                                                                                                                                     |
| `PODR_ANALYTICS_SITE_ID`    | Umami website id, Plausible domain, or GA measurement id. Unused by `goatcounter`.                                                                                                                                                                                                         |
| `PODR_SITE_ORIGIN`          | Canonical origin written into `sitemap.xml` and `robots.txt`. Defaults to `https://podrapp.com`. Set this to your own HTTPS origin when self-hosting.                                                                                                                                      |
| `PODR_ADSENSE_PUBLISHER_ID` | Optional AdSense publisher id (`pub-` and 16 digits). When set, the build writes it into `ads.txt`. Unset leaves the `pub-XXXXXXXXXXXXXXXX` placeholder, which AdSense will not authorize.                                                                                                 |

### 🔄 Development Workflow

```bash
# 1. Start development
yarn start              # Launch dev server

# 2. Make changes
# Edit files in src/ - hot reload active!

# 3. Lint your code
yarn lint               # Check for issues
yarn lint:fix           # Auto-fix problems

# 4. Test your changes
yarn test:watch         # Run tests continuously

# 5. Check code quality
yarn test:coverage      # Write a report under coverage/
```

Development builds load `preact/debug` and can trace re-renders and signal
updates (`?debug=renders,signals`); none of it ships in `yarn build:ci`. See
[docs/DEBUGGING.md](docs/DEBUGGING.md), including the Preact DevTools profiler.

## 🏗️ Project Architecture

### 📁 Repository Structure

This repository is organized as a monorepo containing the main Podr application and reusable packages:

```
📦 podr/
├── 📱 src/                           # Main Podr application
│   ├── 🎨 ui/                        # React/Preact components
│   │   ├── 🧪 __tests__/             # Component test suites
│   │   ├── 📱 App.tsx                # Main application shell
│   │   ├── 🔍 Search.tsx             # Podcast search interface
│   │   ├── 📋 List.tsx               # Podcast listing component
│   │   ├── 📄 Result.tsx             # Individual search results
│   │   └── 🛡️ ErrorBoundary.tsx      # Error handling wrapper
│   ├── 🛠️ utils/                     # Shared utilities & helpers
│   │   ├── 🌐 AppContext.tsx         # Global application state
│   │   ├── 🔧 helpers.ts             # Pure utility functions
│   │   └── 🪝 hooks.ts               # Custom React hooks
│   ├── 📝 types/                     # TypeScript type definitions
│   │   └── testing-library__jest-dom.d.ts
│   └── 🎨 app.scss                   # Global styles & variables
├── 🐧 deploy/                        # Self-hosting configuration (Debian, FreeBSD)
│   ├── 🌐 nginx/                     # nginx server block and headers snippet
│   ├── 🌐 caddy/                     # Caddyfile
│   ├── 🔧 bin/podr-deploy.sh         # Atomic artifact deploy, rollback, list
│   ├── ⏱️ systemd/                   # Debian: daily deploy service and timer
│   └── ⏱️ freebsd/                   # FreeBSD: periodic(8) job and settings
└── 📦 packages/                      # Reusable packages
    └── 🔌 webpack-api-inliner-plugin/ # API inlining webpack plugin
        ├── 📖 README.md              # Plugin documentation
        ├── 📝 CHANGELOG.md           # Release notes
        ├── 🔧 index.ts               # Main plugin implementation
        └── 📋 package.json           # Package configuration
```

### 📦 Packages

- **[webpack-api-inliner-plugin](packages/webpack-api-inliner-plugin/)** - A webpack plugin that fetches API data at build time and inlines it for faster initial page rendering

### 🏛️ Architecture Principles

- **🧩 Component-Based** - Modular, reusable UI components
- **📱 Mobile-First** - Responsive design from ground up
- **⚡ Performance** - Code splitting and lazy loading
- **🔒 Type Safety** - Comprehensive TypeScript coverage
- **🧪 Test Coverage** - Unit and integration testing
- **♿ Accessibility** - WCAG 2.1 AA compliance

### 📶 Offline and Low-Bandwidth Behavior

Podr is built to stay usable on a slow, metered, or absent connection, and on hardware
that feels every wasted millisecond.

| Concern                       | How it is handled                                                                                                                                                                                                                                                    |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **First paint**               | Styles ship inside the bundle — no third-party stylesheet blocks rendering. The top-podcasts list is inlined at build time by the API inliner plugin.                                                                                                                |
| **Repeat and offline visits** | `assets/sw.js` precaches the app shell and this build's hashed assets (the list is injected by `webpack-plugins/copy-assets-plugin.js`). Podcast APIs are network-first with a cache fallback; artwork is cache-first in a size-capped cache; audio is never cached. |
| **Metered connections**       | `navigator.connection.saveData`, `effectiveType`, and `prefers-reduced-data` suppress the background refresh and request the smallest available artwork.                                                                                                             |
| **Long feeds**                | Episode rows render in pages of 30 and use `content-visibility` so off-screen rows cost nothing. Only 60 episodes are persisted, without their unused descriptions, to keep cold starts cheap.                                                                       |
| **Wasted requests**           | Feed and search requests are aborted when superseded or when the app unmounts.                                                                                                                                                                                       |
| **Reduced motion**            | Every transition and scripted scroll respects `prefers-reduced-motion`.                                                                                                                                                                                              |
| **Being offline**             | The UI says so, and keeps showing the podcasts and episodes already on the device instead of clearing them.                                                                                                                                                          |

### 🐳 Dev Container Setup

Experience **zero-config development** with our containerized environment:

```bash
# 🚀 One-click setup in VS Code
code .                  # VS Code will prompt for container reopen
```

**🎁 What's Included:**

- ✅ **Node.js 26** - Latest LTS with optimal performance
- ✅ **Yarn** - Fast, reliable package management
- ✅ **Git + Git LFS** - Full version control with large files
- ✅ **GitHub CLI** - Streamlined GitHub workflow
- ✅ **VS Code Extensions** - Pre-configured development tools

**📦 Pre-installed Extensions:**

- ESLint + Oxfmt - Code quality and formatting
- TypeScript - Enhanced IntelliSense
- CSS Peek - Quick stylesheet navigation
- Auto Rename Tag - Synchronized tag editing
- GitLens - Advanced Git visualization

> 💡 **Pro Tip:** The dev container ensures every team member has an identical development environment!

> ℹ️ The root application uses Yarn and `yarn.lock` for reproducible installs. The publishable webpack plugin package keeps its own npm lockfile under `packages/webpack-api-inliner-plugin/`.

### 🔧 Code Quality Standards

We maintain **enterprise-grade code quality** through automated tooling:

<table>
<tr>
<td>

**📏 Linting & Formatting**

- **ESLint 9** - Modern flat config with TypeScript support
- **React Performance Rules** - Prevents unnecessary re-renders
  - `eslint-plugin-react` - Standard React linting
  - `eslint-plugin-react-perf` - Performance-focused rules
- **Oxfmt** - Consistent code formatting and import sorting
- **EditorConfig** - Cross-IDE consistency

</td>
<td>

**🎯 Type Safety**

- **TypeScript** - 100% type coverage goal
- **Strict Mode** - Maximum type checking
- **Path Aliases** - Clean import statements
- **Modern JSX** - Latest React patterns

</td>
</tr>
</table>

```bash
# 🔍 Check code quality
yarn lint               # Run ESLint checks (catches re-render issues)
yarn lint:fix           # Auto-fix ESLint issues
yarn format             # Format with Oxfmt
yarn format:check       # Check Oxfmt formatting
yarn type-check         # TypeScript validation
```

> 💡 **Performance Tip:** ESLint now catches common re-render issues like inline arrow functions and object/array literals in JSX. See [docs/ESLINT.md](docs/ESLINT.md) for details.

## 🧪 Testing Strategy

**Comprehensive testing** ensures reliability and prevents regressions:

### 🎯 Testing Philosophy

- **Coverage** - `yarn test:coverage` prints statement, branch, and function totals and writes `coverage/` (gitignored). A run of this tree reported 83.73% statements and 71.95% branches, which is under 90%, and nothing fails the build when that number moves. Re-run the command for the current totals.
- **🧩 Component Focus** - Test behavior, not implementation
- **⚡ Fast Feedback** - Sub-second test execution
- **🔄 Continuous** - Tests run on every commit

### 🛠️ Testing Commands

```bash
# 🚀 Quick test run
yarn test                    # Run full test suite

# 👀 Development mode
yarn test:watch             # Watch mode with hot reload

# 📊 Coverage analysis
yarn test:coverage          # Generate detailed coverage report

# 🔍 Specific test patterns
yarn test Button            # Test files matching "Button"
yarn test --testNamePattern="search" # Test names containing "search"
```

### 📋 What We Test

- ✅ **Component Rendering** - UI components render correctly
- ✅ **User Interactions** - Clicks, inputs, and navigation
- ✅ **State Management** - Context and hooks behavior
- ✅ **API Integration** - Mock external dependencies
- ✅ **Error Boundaries** - Graceful error handling

> 📊 **Coverage reports** come from `yarn test:coverage`, which writes `coverage/` (gitignored). `yarn test` and CI do not generate that report.

## 🚀 Deployment & CI/CD

### 🌐 Automated Deployment Pipeline

**Zero-downtime deployments** with enterprise-grade reliability:

```mermaid
graph LR
    A[Push to main] --> B[Cloudflare Pages build]
    B --> E[Live on podrapp.com]
    A --> C[GitHub Actions: lint, test, build]
    F[Daily Build workflow] -->|deploy hook| B
```

Cloudflare Pages builds `main` through its GitHub integration; GitHub Actions
runs the checks alongside it and does not upload the site. The Daily Build
workflow calls a Pages deploy hook so the inlined top-podcasts data stays
fresh. See [docs/CLOUDFLARE_PAGES.md](docs/CLOUDFLARE_PAGES.md).

### 🎯 Deployment Features

<table>
<tr>
<td>

**🔄 Continuous Deployment**

- ✅ **Auto Deploy** - Every `main` push goes live
- ✅ **Preview Deploys** - Each PR gets preview URL
- ✅ **Rollback Ready** - One-click revert capability
- ✅ **Zero Downtime** - Seamless deployments

</td>
<td>

**⚡ Performance Optimized**

- ✅ **Global CDN** - Edge caching worldwide
- ✅ **Compression** - Gzip/Brotli for all assets
- ✅ **Caching** - Aggressive browser caching
- ✅ **Security Headers** - CSP, HSTS, and more

</td>
</tr>
</table>

### 🛠️ Manual Deployment

```bash
# 📦 Build for production
yarn build:ci               # Optimized production build

# 🚀 Redeploy production without a commit: the Daily Build workflow asks
# Cloudflare Pages for a fresh build through its deploy hook
gh workflow run daily-build.yml

# 🔍 Preview deployment locally
yarn serve                  # Serve built files locally
```

### 🐧 Self-Hosting on Debian or FreeBSD

Podr builds to plain static files, so Cloudflare Pages is a convenience rather
than a requirement. [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md) covers running Podr on
your own Debian host or FreeBSD jail with free software only, and `deploy/` ships
the configuration:

| Path                                 | Purpose                                                                                                   |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `deploy/nginx/`, `deploy/caddy/`     | The hosted site's behaviour written for nginx and Caddy — real files, 404s, security headers, cache tiers |
| `deploy/bin/podr-deploy.sh`          | Atomic artifact deploy with `rollback` and `list`                                                         |
| `deploy/systemd/`, `deploy/freebsd/` | Daily deploys via a systemd timer or `periodic(8)`                                                        |

Analytics is opt-in and off by default; self-hosted [Umami](https://umami.is/),
[Plausible](https://plausible.io/self-hosted-web-analytics), and
[GoatCounter](https://www.goatcounter.com/) are supported alongside Google
Analytics.

### 📈 Build Optimizations

- **🗜️ Bundle Splitting** - Separate vendor and app chunks
- **🎯 Tree Shaking** - Dead code elimination
- **📦 Asset Optimization** - Image compression and minification
- **🔗 Preload Hints** - Critical resource prioritization

## 🤝 Contributing

**We ❤️ contributions!** Help make Podr even better for the podcast community.

### 🚀 Quick Contribution Guide

```bash
# 1. 🍴 Fork the repository
gh repo fork cascadiacollections/podr

# 2. 🌟 Create feature branch
git checkout -b feature/amazing-feature

# 3. ✨ Make your changes
# Edit files, add tests, update docs

# 4. ✅ Verify quality
yarn test                    # Run tests
yarn build:ci                # Ensure the production build passes

# 5. 📝 Commit with clear message
git commit -m "feat: add amazing feature that does X"

# 6. 🚀 Push and create PR
git push origin feature/amazing-feature
gh pr create --title "Add amazing feature" --body "Description of changes"
```

### 🎯 Contribution Types

| Type                 | Description               | Examples                            |
| -------------------- | ------------------------- | ----------------------------------- |
| 🐛 **Bug Fixes**     | Fix broken functionality  | Resolve search issues, fix styling  |
| ✨ **Features**      | Add new capabilities      | New UI components, API integrations |
| 📚 **Documentation** | Improve project docs      | README updates, code comments       |
| ⚡ **Performance**   | Speed improvements        | Bundle optimization, caching        |
| 🧹 **Refactoring**   | Code quality improvements | TypeScript migration, cleanup       |
| 🔒 **Security**      | Security improvements     | Vulnerability fixes, updates        |

### 📋 Contribution Guidelines

- ✅ **Follow Code Style** - Oxlint, ESLint, and Oxfmt enforced
- ✅ **Write Tests** - Add or update tests for the behavior you change
- ✅ **Update Docs** - Keep README and comments current
- ✅ **Small PRs** - Focused, reviewable changes
- ✅ **Clear Commits** - Use conventional commit format
- ✅ **Security First** - Report vulnerabilities privately (see [SECURITY.md](SECURITY.md))

> 📖 **Detailed guidelines:** See [CONTRIBUTING.md](CONTRIBUTING.md) for complete information

## 🔒 Security

We take security seriously. If you discover a security vulnerability:

- **DO NOT** open a public issue
- See [SECURITY.md](SECURITY.md) for responsible disclosure instructions
- Report it privately through [GitHub private vulnerability reporting](https://github.com/cascadiacollections/podr/security/advisories/new)

## 📊 Project Stats

<div align="center">

![GitHub repo size](https://img.shields.io/github/repo-size/cascadiacollections/podr)
![GitHub code size in bytes](https://img.shields.io/github/languages/code-size/cascadiacollections/podr)
![GitHub last commit](https://img.shields.io/github/last-commit/cascadiacollections/podr)
![GitHub commit activity](https://img.shields.io/github/commit-activity/m/cascadiacollections/podr)

</div>

---

## 📄 License

This project is licensed under the **MIT License** - see the [LICENSE](LICENSE) file for details.

**🎉 Free to use, modify, and distribute!**

---

## 🙏 Acknowledgments

**Podr stands on the shoulders of giants:**

<table>
<tr>
<td align="center">

**🚀 Performance**
[Preact](https://preactjs.com/) - Lightning-fast React alternative
[Rush Stack](https://rushstack.io/) - Enterprise build tools

</td>
<td align="center">

**🎨 Design**
[Pico.css](https://picocss.com/) - Elegant minimal framework
[PostCSS](https://postcss.org/) - Modern CSS processing

</td>
<td align="center">

**☁️ Infrastructure**
[Cloudflare Pages](https://pages.cloudflare.com/) - Global edge deployment
[GitHub Actions](https://github.com/features/actions) - CI/CD automation

</td>
</tr>
</table>

---

<div align="center">

**🎵 Made with ❤️ by the Podr team**

_Empowering podcast discovery, one search at a time_

**[⭐ Give us a star](../../stargazers) if Podr helped you discover amazing podcasts!**

</div>
