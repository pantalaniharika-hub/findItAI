const config = {
    darkMode: 'class',
    content: [
        './app/**/*.{js,jsx}',
        './components/**/*.{js,jsx}',
        './lib/**/*.{js,jsx}',
    ],
    theme: {
        extend: {
            colors: {
                brand: {
                    primary: 'rgb(var(--brand-primary) / <alpha-value>)',
                    primaryHover: 'rgb(var(--brand-primary-hover) / <alpha-value>)',
                    accent: 'rgb(var(--brand-accent) / <alpha-value>)',
                },
                surface: {
                    canvas: 'rgb(var(--surface-canvas) / <alpha-value>)',
                    card: 'rgb(var(--surface-card) / <alpha-value>)',
                    muted: 'rgb(var(--surface-muted) / <alpha-value>)',
                },
                ink: {
                    primary: 'rgb(var(--ink-primary) / <alpha-value>)',
                    secondary: 'rgb(var(--ink-secondary) / <alpha-value>)',
                    muted: 'rgb(var(--ink-muted) / <alpha-value>)',
                },
                line: {
                    subtle: 'rgb(var(--line-subtle) / <alpha-value>)',
                },
                status: {
                    success: 'rgb(var(--status-success) / <alpha-value>)',
                    warning: 'rgb(var(--status-warning) / <alpha-value>)',
                    error: 'rgb(var(--status-error) / <alpha-value>)',
                },
            },
            fontFamily: {
                sans: ['var(--font-inter)', 'system-ui', '-apple-system', 'sans-serif'],
            },
            borderRadius: {
                card: '1rem', // 16px
                control: '0.75rem', // 12px
            },
            boxShadow: {
                soft: '0 1px 3px 0 rgba(15, 23, 42, 0.06), 0 6px 20px -6px rgba(15, 23, 42, 0.08)',
                elevated: '0 10px 30px -10px rgba(15, 23, 42, 0.12)',
            },
            spacing: {
                sidebar: '16rem',
            },
        },
    },
    plugins: [],
};
export default config;
