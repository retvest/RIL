"""retvest-ril: zero-dependency Python SDK for the `ril` CLI."""
from .agent import RilApprovalRequiredError, RilDeniedError, RilToolGuard, ril_govern
from .bootstrap import RilBootstrapError, ensure_ril_binary
from .client import (
    RilCheckResult,
    RilClient,
    RilDiagnostic,
    RilError,
    RilTestCase,
    RilTestResult,
)

__version__ = "0.4.1"
__all__ = [
    "RilClient",
    "RilError",
    "RilCheckResult",
    "RilTestResult",
    "RilDiagnostic",
    "RilTestCase",
    "RilDeniedError",
    "RilApprovalRequiredError",
    "ril_govern",
    "RilToolGuard",
    "ensure_ril_binary",
    "RilBootstrapError",
    "__version__",
]
