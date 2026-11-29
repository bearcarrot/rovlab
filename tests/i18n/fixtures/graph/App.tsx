const lazyNamed = (..._a: unknown[]) => null;
export const R1 = lazyNamed(() => import("./r1"), "R1", "p1");
export const R2 = lazyNamed(() => import("./r2"), "R2", "p2");
export const Adm = lazyNamed(() => import("./adm"), "Adm");
