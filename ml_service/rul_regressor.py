"""
AeroTwin Optional Python Parity Reference — Random Forest RUL Regressor
Note: The live web application runs a TypeScript Random Forest Regressor directly
inside Node.js (/server/ml/randomForestRul.ts) because scikit-learn is not
pre-installed in the default AI Studio runtime container.
"""

import numpy as np
from sklearn.ensemble import RandomForestRegressor


def generate_synthetic_degradation(n_traj: int = 36, seed: int = 2026999):
    rng = np.random.default_rng(seed)
    X, y = [], []
    for traj in range(n_traj):
        start_h = rng.uniform(280, 520)
        lifespan = rng.uniform(160, 300)
        mode = traj % 4
        for step in range(20):
            progress = step / 19.0
            accel = progress ** 1.65
            remaining = max(4.0, lifespan * (1.0 - progress))
            op_h = start_h + lifespan * progress
            t_b = 1.45 if mode == 1 else (1.05 if mode == 0 else 0.45)
            l_b = 1.45 if mode == 2 else (1.0 if mode == 0 else 0.4)
            v_b = 1.45 if mode == 3 else (1.0 if mode == 0 else 0.4)
            X.append([
                op_h,
                162 + accel * 48 * t_b,
                708 + accel * 115 * t_b,
                0.05 + accel * 1.9 * l_b,
                1.9 + accel * 5.2 * v_b,
                accel * 4.8,
                min(1.0, accel * 0.85),
                min(1.0, accel * 0.72),
            ])
            y.append(remaining)
    return np.array(X), np.array(y)


def train_and_demo():
    X, y = generate_synthetic_degradation()
    model = RandomForestRegressor(n_estimators=24, max_depth=8, random_state=2026999)
    model.fit(X, y)
    preds = np.array([tree.predict([[415, 168, 720, 0.2, 2.0, 0.3, 0.05, 0.08]])[0] for tree in model.estimators_])
    print(f"Predicted synthetic RUL: {preds.mean():.1f} h +/- {preds.std():.1f} h")


if __name__ == "__main__":
    train_and_demo()
