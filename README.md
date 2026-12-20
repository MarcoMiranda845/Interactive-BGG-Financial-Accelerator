# Interactive BGG (1999) Financial Accelerator

Interactive, browser-based DSGE simulator for the **Bernanke, Gertler & Gilchrist (1999)** financial accelerator model. Built with pure HTML, CSS, JavaScript, and KaTeX—no backend or installation required.

🔗 **Live Demo:** https://marcomiranda845.github.io/Interactive-BGG-Financial-Accelerator/

## What It Does
It features three model variants—Baseline BGG, Investment Delays, and two-sector Heterogeneous Firms with differential credit access—alongside dynamic cumulative monetary, technology, government spending, and wealth shocks running at 60 fps. You can also click any chart to inspect its log-linearized equation and shock transmission chain, and stress-test leverage, credit spread elasticity, and Taylor rule parameters to observe unstable boom-bust loops and equilibrium indeterminacy.

## Project Structure
```text
├── index.html    # Landing page and interactive lab interface
├── styles.css    # Dark navy & gold institutional UI
├── solver.js     # Log-linearized dynamics and stability diagnostics
└── app.js        # Real-time canvas loop, shocks, and KaTeX rendering
