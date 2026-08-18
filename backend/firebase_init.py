"""
Firebase Admin SDK initialization and Firestore / Auth clients.
"""

import os
import json
import firebase_admin
from firebase_admin import credentials, firestore, auth
from dotenv import load_dotenv

load_dotenv()

FIREBASE_PROJECT_ID = os.getenv("FIREBASE_PROJECT_ID", "form-collection-platform")
FIREBASE_CREDENTIALS = os.getenv("FIREBASE_CREDENTIALS")

# Initialize Firebase Admin App
try:
    if not firebase_admin._apps:
        cred = None
        if FIREBASE_CREDENTIALS:
            try:
                # Try parsing as JSON string
                cred_dict = json.loads(FIREBASE_CREDENTIALS)
                cred = credentials.Certificate(cred_dict)
            except json.JSONDecodeError:
                # If not JSON string, treat as file path
                if os.path.exists(FIREBASE_CREDENTIALS):
                    cred = credentials.Certificate(FIREBASE_CREDENTIALS)
                else:
                    raise ValueError(f"FIREBASE_CREDENTIALS is neither valid JSON nor existing file path: {FIREBASE_CREDENTIALS}")
        elif os.path.exists("firebase-credentials.json"):
            cred = credentials.Certificate("firebase-credentials.json")
        elif os.path.exists("../firebase-credentials.json"):
            cred = credentials.Certificate("../firebase-credentials.json")
        else:
            # Fall back to application default credentials
            cred = credentials.ApplicationDefault()

        firebase_admin.initialize_app(cred, {
            "projectId": FIREBASE_PROJECT_ID
        })

    db = firestore.client()
    firebase_auth = auth

except Exception as e:
    # Fail fast and loud on startup if Firebase cannot be initialized
    print(f"FATAL: Firebase Admin SDK initialization failed: {e}")
    raise e
