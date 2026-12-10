/*
 * 6.3.4: a slider's name as people read it: a Greek name as its letter (phi
 * is φ, lambda is λ, omega_1 is ω_1), every other name as it is. The cards of
 * formulas, the slider strips under charts in notes and the editor's slider
 * pills show it; the name itself (what formulas and chart lines use) stays.
 * Pure: no DOM, no Obsidian.
 */

const GREEK: Record<string, string> = {
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ',
    lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};

/** The name of a slider as it shows: φ for phi, λ_1 for lambda_1, a for a. */
export function shownName(name: string): string {
    const m = /^([A-Za-z]+)(_[A-Za-z0-9_]*)?$/.exec(name);
    if (!m || !GREEK[m[1]]) return name;
    return GREEK[m[1]] + (m[2] ?? '');
}
