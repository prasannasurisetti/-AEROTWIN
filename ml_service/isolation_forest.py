"""
AeroTwin Optional Python Parity Reference — Isolation Forest Anomaly Detection
Note: The live web application runs a mathematically equivalent TypeScript Isolation Forest
directly inside Node.js (/server/ml/isolationForest.ts) because scikit-learn is not
pre-installed in the default AI Studio runtime container.
"""

import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler


def generate_synthetic_normal(n_samples: int = 640, seed: int = 2026047) -> np.ndarray:
    rng = np.random.default_rng(seed)
    rpm_res = rng.normal(0, 55, n_samples)
    cht = rng.uniform(140, 185, n_samples)
    cht_res = rng.normal(0, 3.8, n_samples)
    egt_res = rng.normal(0, 9.5, n_samples)
    oil_press = rng.uniform(3.2, 4.9, n_samples)
    oil_press_res = rng.normal(0, 0.14, n_samples)
    oil_temp_res = rng.normal(0, 2.5, n_samples)
    fuel_res = rng.normal(0, 0.55, n_samples)
    vib = np.maximum(0.5, rng.uniform(1.3, 2.7, n_samples))
    vib_res = rng.normal(0, 0.24, n_samples)
    return np.column_stack([
        rpm_res, cht, cht_res, egt_res, oil_press,
        oil_press_res, oil_temp_res, fuel_res, vib, vib_res
    ])


def train_and_demo():
    X_train = generate_synthetic_normal()
    scaler = StandardScaler().fit(X_train)
    model = IsolationForest(n_estimators=64, max_samples=128, random_state=2026047)
    model.fit(scaler.transform(X_train))

    sample_normal = scaler.transform([[5, 165, 2, 4, 4.0, -0.05, 1, 0.1, 1.9, 0.1]])
    sample_overheat = scaler.transform([[40, 224, 52, 118, 2.1, -1.6, 22, 2.8, 5.8, 3.4]])

    print("Normal decision_function:", float(model.decision_function(sample_normal)[0]))
    print("Overheat decision_function:", float(model.decision_function(sample_overheat)[0]))


if __name__ == "__main__":
    train_and_demo()
