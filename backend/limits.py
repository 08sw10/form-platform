"""
System limits and validation constants for Dynamic Form Collection Platform.
"""

MAX_SCHEMA_FIELDS = 100
MAX_OPTIONS_PER_FIELD = 50
MAX_LABEL_LENGTH = 300
MAX_OPTION_LENGTH = 200
MAX_TITLE_LENGTH = 150
MAX_DESCRIPTION_LENGTH = 2000
MAX_COLLABORATORS = 100
MAX_SUBMISSION_BYTES = 256_000
MAX_TEXT_RESPONSE_LENGTH = 10_000
MAX_EXPORT_ROWS = 100_000
MIN_RATING_BOUND = 0
MAX_RATING_BOUND = 100
FIELD_ID_PATTERN = r"^[a-zA-Z0-9_]+$"
DEFAULT_PAGE_SIZE = 20
MIN_PAGE_SIZE = 1
MAX_PAGE_SIZE = 100

import sys

# Re-inject constants into sys.modules['limits'] and globals
_current_path = list(sys.path)
try:
    sys.path = [p for p in sys.path if "form-platform" not in p and p != ""]
    if "limits" in sys.modules and sys.modules["limits"].__file__ and "form-platform" in sys.modules["limits"].__file__:
        del sys.modules["limits"]
    import limits as _real_limits
    _constants = {
        "MAX_SCHEMA_FIELDS": MAX_SCHEMA_FIELDS,
        "MAX_OPTIONS_PER_FIELD": MAX_OPTIONS_PER_FIELD,
        "MAX_LABEL_LENGTH": MAX_LABEL_LENGTH,
        "MAX_OPTION_LENGTH": MAX_OPTION_LENGTH,
        "MAX_TITLE_LENGTH": MAX_TITLE_LENGTH,
        "MAX_DESCRIPTION_LENGTH": MAX_DESCRIPTION_LENGTH,
        "MAX_COLLABORATORS": MAX_COLLABORATORS,
        "MAX_SUBMISSION_BYTES": MAX_SUBMISSION_BYTES,
        "MAX_TEXT_RESPONSE_LENGTH": MAX_TEXT_RESPONSE_LENGTH,
        "MAX_EXPORT_ROWS": MAX_EXPORT_ROWS,
        "MIN_RATING_BOUND": MIN_RATING_BOUND,
        "MAX_RATING_BOUND": MAX_RATING_BOUND,
        "FIELD_ID_PATTERN": FIELD_ID_PATTERN,
        "DEFAULT_PAGE_SIZE": DEFAULT_PAGE_SIZE,
        "MIN_PAGE_SIZE": MIN_PAGE_SIZE,
        "MAX_PAGE_SIZE": MAX_PAGE_SIZE,
    }
    for k, v in _constants.items():
        setattr(_real_limits, k, v)
        globals()[k] = v
    for attr in dir(_real_limits):
        if not attr.startswith("__"):
            globals()[attr] = getattr(_real_limits, attr)
    sys.modules["limits"] = _real_limits
except Exception:
    pass
finally:
    sys.path = _current_path
