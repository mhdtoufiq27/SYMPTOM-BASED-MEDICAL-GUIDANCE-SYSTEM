from flask import (
    Flask, request, jsonify, render_template,
    abort, send_file, session, redirect, url_for
)
from flask_cors import CORS
import json
import os
import re
import io
import sqlite3
from datetime import datetime
from werkzeug.security import generate_password_hash, check_password_hash

# ================= PDF =================
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer,
    ListFlowable, ListItem
)
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.pagesizes import letter

# =====================================================
# FLASK CONFIG
# =====================================================

app = Flask(
    __name__,
    template_folder="../frontend/templates",
    static_folder="../frontend/static"
)

app.secret_key = "super_secret_key_123"
CORS(app)

# =====================================================
# DATABASE INIT
# =====================================================

def init_db():
    conn = sqlite3.connect("users.db")
    c = conn.cursor()
    c.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT UNIQUE,
            password TEXT
        )
    """)
    conn.commit()
    conn.close()

init_db()

# =====================================================
# LOAD MEDICAL DATA
# =====================================================

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(BASE_DIR, "..", "data", "medical_data.json")

with open(DATA_FILE, "r", encoding="utf-8") as f:
    DATA = json.load(f)

# =====================================================
# UTILITIES
# =====================================================

def normalize(text):
    text = text.lower()
    text = re.sub(r"[^\w\s]", " ", text)
    return re.sub(r"\s+", " ", text).strip()

def slugify(text):
    return text.lower().replace(" ", "-").replace("(", "").replace(")", "")

SLUG_MAP = {
    slugify(item.get("condition", "")): item
    for item in DATA
}

# =====================================================
# AUTH ROUTES
# =====================================================

@app.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "POST":
        email = request.form.get("email")
        password = request.form.get("password")

        hashed = generate_password_hash(password)

        conn = sqlite3.connect("users.db")
        c = conn.cursor()
        try:
            c.execute("INSERT INTO users (email, password) VALUES (?, ?)",
                      (email, hashed))
            conn.commit()
        except:
            conn.close()
            return "User already exists"
        conn.close()

        return redirect(url_for("login"))

    return render_template("register.html")

@app.route("/login", methods=["GET", "POST"])
def login():
    error = None

    if request.method == "POST":
        email = request.form.get("email")
        password = request.form.get("password")

        conn = sqlite3.connect("users.db")
        c = conn.cursor()
        c.execute("SELECT * FROM users WHERE email=?", (email,))
        user = c.fetchone()
        conn.close()

        if user and check_password_hash(user[2], password):
            session["user"] = email
            return redirect(url_for("home"))
        else:
            error = "Invalid email or password"

    return render_template("login.html", error=error)


@app.route("/logout")
def logout():
    session.pop("user", None)
    return redirect(url_for("login"))

@app.route("/browse")
def browse():
    if "user" not in session:
        return redirect(url_for("login"))
    return render_template("all.html")

@app.route("/category-browser")
def category_browser():
    if "user" not in session:
        return redirect(url_for("login"))
    return render_template("categories.html")

@app.route("/categories")
def categories():
    category_map = {}
    for item in DATA:
        category = item.get("category", "General")
        category_map.setdefault(category, []).append(item)
    return jsonify(category_map)

@app.route("/all")
def get_all():
    return jsonify({
        "total": len(DATA),
        "data": DATA
    })    

# ==========================================
# CONDITION DETAIL PAGE
# ==========================================

@app.route("/condition/<slug>")
def condition_detail(slug):

    for item in DATA:

        condition_slug = (
            item.get("condition", "")
            .lower()
            .strip()
            .replace(" ", "-")
            .replace("(", "")
            .replace(")", "")
        )

        if condition_slug == slug:

            return render_template(
                "condition_detail.html",
                data=item
            )

    abort(404)    

# =====================================================
# HOME
# =====================================================

@app.route("/")
def home():
    if "user" not in session:
        return redirect(url_for("login"))
    return render_template("index.html")

# =====================================================
# ANALYZE
# =====================================================

@app.route("/analyze", methods=["POST"])
def analyze():
    data = request.get_json()
    user_text = normalize(data.get("symptoms", ""))

    results = []
    words = set(user_text.split())

    for issue in DATA:
        score = 0
        symptom_count = 0

        for s in issue.get("symptoms", []):
            name = s.get("name") if isinstance(s, dict) else s
            name = normalize(name)

            if name in user_text:
                score += 50

            score += len(words & set(name.split())) * 10
            symptom_count += 1

        if score > 0:
            confidence = min(100, int(score / (symptom_count * 60) * 100))
            results.append({
                **issue,
                "confidence": confidence
            })

    results.sort(key=lambda x: x["confidence"], reverse=True)
    return jsonify({"suggestions": results[:10]})

# =====================================================
# PDF DOWNLOAD (FINAL CLEAN VERSION)
# =====================================================

@app.route("/download-report", methods=["POST"])
def download_report():
    data = request.get_json()
    patient_name = data.get("patientName", "Anonymous")
    results = data.get("results", [])

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter)
    elements = []
    styles = getSampleStyleSheet()

    elements.append(Paragraph("<b>MediGuide Medical Report</b>", styles["Title"]))
    elements.append(Spacer(1, 10))

    elements.append(Paragraph(
        f"<b>Date:</b> {datetime.now().strftime('%d %B %Y, %I:%M %p')}",
        styles["Normal"]
    ))
    elements.append(Paragraph(
        f"<b>Patient:</b> {patient_name}",
        styles["Normal"]
    ))
    elements.append(Spacer(1, 20))

    for i, item in enumerate(results, 1):

        elements.append(Paragraph(
            f"<b>{i}. {item.get('condition')}</b>",
            styles["Heading2"]
        ))
        elements.append(Spacer(1, 6))

        elements.append(Paragraph(
            f"Category: {item.get('category')}",
            styles["Normal"]
        ))
        elements.append(Paragraph(
            f"Severity: {item.get('severity')}",
            styles["Normal"]
        ))
        elements.append(Paragraph(
            f"Confidence: {item.get('confidence')}%",
            styles["Normal"]
        ))
        elements.append(Spacer(1, 12))

        # Symptoms formatted
        symptoms = item.get("symptoms")
        if symptoms:
            elements.append(Paragraph("<b>Symptoms</b>", styles["Heading3"]))
            elements.append(Spacer(1, 6))

            for s in symptoms:
                if isinstance(s, dict):
                    elements.append(Paragraph(
                        f"<b>{s.get('name')}</b>",
                        styles["Normal"]
                    ))

                    if s.get("description"):
                        elements.append(Paragraph(
                            f"• {s.get('description')}",
                            styles["Normal"]
                        ))

                    if s.get("common_causes"):
                        elements.append(Paragraph("• Common Causes:", styles["Normal"]))
                        elements.append(ListFlowable([
                            ListItem(Paragraph(c, styles["Normal"]))
                            for c in s.get("common_causes")
                        ]))

                else:
                    elements.append(Paragraph(f"• {s}", styles["Normal"]))

            elements.append(Spacer(1, 12))

        # Guidance
        guidance = item.get("guidance", {})

        def add_section(title, items):
            if items:
                elements.append(Paragraph(f"<b>{title}</b>", styles["Heading3"]))
                elements.append(Spacer(1, 6))
                elements.append(ListFlowable([
                    ListItem(Paragraph(str(x), styles["Normal"]))
                    for x in items
                ]))
                elements.append(Spacer(1, 12))

        add_section("Home Care", guidance.get("home_care"))
        add_section("Precautions", guidance.get("precautions"))
        add_section("Consult Doctor If", guidance.get("doctor_when"))
        add_section("Emergency Warning", guidance.get("emergency"))

        elements.append(Spacer(1, 20))

    elements.append(Paragraph(
        "Disclaimer: Informational only. Not a medical diagnosis.",
        styles["Italic"]
    ))

    doc.build(elements)
    buffer.seek(0)

    return send_file(
        buffer,
        as_attachment=True,
        download_name="MediGuide_Detailed_Report.pdf",
        mimetype="application/pdf"
    )
@app.route("/symptoms-list")
def symptoms_list():

    symptoms = set()

    for item in DATA:
        for s in item.get("symptoms", []):

            if isinstance(s, dict):
                symptoms.add(s.get("name", "").lower())
            else:
                symptoms.add(str(s).lower())

    return jsonify(sorted(list(symptoms)))

# =====================================================
# RUN
# =====================================================

if __name__ == "__main__":
    app.run(debug=True)