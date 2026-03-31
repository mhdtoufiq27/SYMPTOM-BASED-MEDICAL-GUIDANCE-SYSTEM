let recognition;
let isListening = false;
let currentSuggestions = [];
let visibleCount = 3;

/* ================= TEXT TO SPEECH ================= */

function speak(text) {
  if (!("speechSynthesis" in window)) return;

  window.speechSynthesis.cancel();

  const msg = new SpeechSynthesisUtterance(text);
  msg.lang = "en-US";
  msg.rate = 0.95;
  msg.pitch = 1;

  window.speechSynthesis.speak(msg);
}

/* ================= VOICE INPUT ================= */

function startVoice() {

  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    alert("Voice search works only in Chrome.");
    return;
  }

  if (isListening) return;

  recognition = new SpeechRecognition();

  recognition.lang = "en-US";
  recognition.interimResults = false;
  recognition.continuous = false;

  isListening = true;

  recognition.onresult = (event) => {

    const speech = event.results[0][0].transcript.trim();
    isListening = false;

    const textarea = document.getElementById("symptoms");

    if (textarea) textarea.value = speech;

    analyze();
  };

  recognition.onerror = () => {
    isListening = false;
  };

  recognition.onend = () => {
    isListening = false;
  };

  recognition.start();
}

/* ================= ANALYZE ================= */

function analyze() {

  const textarea = document.getElementById("symptoms");

  if (!textarea) return;

  const text = textarea.value.trim();

  if (!text) {
    alert("Enter symptoms first");
    return;
  }

  toggleLoader(true);
  clearResults();

  fetch("/analyze", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ symptoms: text })
  })

  .then(res => res.json())

  .then(data => {

    toggleLoader(false);

    if (data.suggestions && data.suggestions.length > 0) {

      currentSuggestions = data.suggestions;
      visibleCount = 3;

      renderSuggestions();
      scrollToResults();

      speak("Most likely condition is " + data.suggestions[0].condition);

    } else {

      showMessage("No match", "Consult a doctor if symptoms persist");

    }

  })

  .catch(() => {

    toggleLoader(false);

    showMessage("Server error", "Please try again later");

  });
}

/* ================= HELPERS ================= */

function toggleLoader(show) {

  const loader = document.getElementById("loader");

  if (!loader) return;

  loader.classList.toggle("hidden", !show);
}

function clearResults() {

  const resultDiv = document.getElementById("result");

  if (resultDiv) resultDiv.innerHTML = "";
}

function showMessage(title, text) {

  const resultDiv = document.getElementById("result");

  if (!resultDiv) return;

  resultDiv.innerHTML = `
  <div class="info-card">
    <h4>${title}</h4>
    <p>${text}</p>
  </div>
  `;
}

function scrollToResults() {

  const resultDiv = document.getElementById("result");

  if (resultDiv) {
    resultDiv.scrollIntoView({
      behavior: "smooth"
    });
  }
}

/* ================= SLUG ================= */

function slugify(text) {

  return (text || "")
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

/* ================= RENDER RESULTS ================= */
function renderSuggestions(){

const resultDiv=document.getElementById("result");

if(!resultDiv) return;

let html=`<div class="result-wrapper">`;

/* ================= AI PROBABILITY GRAPH ================= */

html+=`

<div class="ai-card">

<h3>📊 AI Probability Analysis</h3>

<div class="probability-chart">

`;

currentSuggestions.slice(0,5).forEach(item=>{

html+=`

<div class="prob-row">

<div class="prob-name">
${item.condition}
</div>

<div class="prob-bar-bg">
<div class="prob-bar" style="width:${item.confidence}%"></div>
</div>

<div class="prob-value">
${item.confidence}%
</div>

</div>

`;

});

html+=`</div></div>`;

/* ===== AI EXPLANATION ===== */

if(currentSuggestions.length > 0){

const top = currentSuggestions[0];

const userSymptoms = document
.getElementById("symptoms")
.value
.toLowerCase()
.split(",")
.map(s => s.trim());

const conditionSymptoms =
(top.symptoms || [])
.map(s => (typeof s === "object" ? s.name : s).toLowerCase());

const matched = userSymptoms.filter(sym =>
conditionSymptoms.includes(sym)
);

html += `

<div class="ai-explanation-card">

<h3>🧠 AI Explanation</h3>

<p>
Based on the symptoms you entered:
<strong>${userSymptoms.join(", ")}</strong>
</p>

<p>
The system predicts
<strong>${top.condition}</strong>
as the most likely condition.
</p>

<div class="matched-symptoms">

<h4>✔ Matched Symptoms</h4>

<ul>

${matched.map(s => `<li>${s}</li>`).join("")}

</ul>

</div>

<div class="ai-confidence">
Prediction Confidence: ${top.confidence}%
</div>

</div>

`;
}
/* ================= RESULT CARDS ================= */

currentSuggestions.slice(0,visibleCount).forEach((data,index)=>{

html+=`

<div class="result-card clickable"
onclick="openCondition('${slugify(data.condition)}')">

<div class="result-header">

<h3>${data.condition}</h3>

<span class="confidence-text">
Confidence: ${data.confidence}%
</span>

</div>

`;
html += `

<div class="result-actions">

<button class="details-btn"
onclick="event.stopPropagation(); openCondition('${slugify(data.condition)}')">

🔍 View Full Details

</button>

<button class="secondary-btn"
onclick="event.stopPropagation(); downloadSingleReport(${index})">

📄 Download Report

</button>

</div>

`;
if(data.symptoms){

html += `<div class="section-title">Matched Symptoms</div><ul>`;

data.symptoms.slice(0,4).forEach(s=>{

html += `<li>${typeof s==="object" ? s.name : s}</li>`;

});

html += `</ul>`;

}
/* ================= HOME CARE ================= */

if(data.guidance?.home_care){

html+=`<div class="section-title">🏠 Home Care</div><ul>`;

data.guidance.home_care.forEach(item=>{
html+=`<li>${item}</li>`;
});

html+=`</ul>`;
}

/* ================= PRECAUTIONS ================= */

if(data.guidance?.precautions){

html+=`<div class="section-title">🛡 Precautions</div><ul>`;

data.guidance.precautions.forEach(item=>{
html+=`<li>${item}</li>`;
});

html+=`</ul>`;
}

/* ================= CONSULT DOCTOR ================= */

if(data.guidance?.doctor_when){

html+=`<div class="section-title">⚠ Consult Doctor If</div><ul>`;

data.guidance.doctor_when.forEach(item=>{
html+=`<li>${item}</li>`;
});

html+=`</ul>`;
}

/* ================= EMERGENCY ================= */

if(data.guidance?.emergency){

html+=`<div class="section-title emergency-title">🚨 Emergency</div><ul>`;

data.guidance.emergency.forEach(item=>{
html+=`<li class="emergency-item">${item}</li>`;
});

html+=`</ul>`;
}

/* ================= DOWNLOAD BUTTON ================= */

html+=`

<button class="secondary-btn"
onclick="event.stopPropagation();downloadSingleReport(${index})">

📄 Download Report

</button>

</div>

`;

});

/* ================= VIEW MORE ================= */

if(currentSuggestions.length>visibleCount){

html+=`

<div style="text-align:center;margin-top:20px">

<button onclick="showMore()">
View More
</button>

</div>

`;

}

/* ================= FULL REPORT ================= */

html+=`

<div style="text-align:center;margin-top:20px">

<button class="primary-btn"
onclick="downloadReport(null,true)">

📄 Download Full Report

</button>

</div>

</div>

`;

resultDiv.innerHTML=html;

}

/* ================= DOWNLOAD ================= */

function downloadSingleReport(index) {
  downloadReport(currentSuggestions[index], false);
}

function downloadReport(data, all=false) {

  fetch("/download-report", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      results: all ? currentSuggestions : [data]
    })
  })

  .then(res => res.blob())

  .then(blob => {

    const url = window.URL.createObjectURL(blob);

    const a = document.createElement("a");

    a.href = url;
    a.download = "MediGuide_Report.pdf";

    document.body.appendChild(a);
    a.click();
    a.remove();

    window.URL.revokeObjectURL(url);
  });
}

/* ================= OPEN CONDITION ================= */

function openCondition(slug) {
  window.location.href = "/condition/" + slug;
}

/* ================= SHOW MORE ================= */

function showMore() {
  visibleCount += 3;
  renderSuggestions();
}

/* ================= ENTER KEY ================= */

document.addEventListener("DOMContentLoaded", () => {

  const textarea = document.getElementById("symptoms");

  if (!textarea) return;

  textarea.addEventListener("keydown", e => {

    if (e.key === "Enter" && !e.shiftKey) {

      e.preventDefault();
      analyze();

    }

  });

});

/* ================= AUTOCOMPLETE ================= */

let allSymptoms = [];

document.addEventListener("DOMContentLoaded", () => {

  const textarea = document.getElementById("symptoms");
  const suggestionBox = document.getElementById("suggestions");

  if (!textarea || !suggestionBox) return;

  fetch("/symptoms-list")
  .then(res => res.json())
  .then(data => allSymptoms = data)
  .catch(()=>{});   // prevents error if route missing

  textarea.addEventListener("input", () => {

    const value = textarea.value
      .split(",")
      .pop()
      .trim()
      .toLowerCase();

    suggestionBox.innerHTML = "";

    if (!value) return;

    const matches = allSymptoms
      .filter(s => s.toLowerCase().startsWith(value))
      .slice(0,5);

    matches.forEach(match => {

      const div = document.createElement("div");
      div.className = "autocomplete-item";
      div.textContent = match;

      div.onclick = () => {

        const parts = textarea.value.split(",");

        parts.pop();
        parts.push(" " + match);

        textarea.value = parts.join(",") + ", ";

        suggestionBox.innerHTML = "";
      };

      suggestionBox.appendChild(div);
    });

  });

});
function getRiskLevel(confidence){

if(confidence >= 75)
return {text:"High",color:"#e74c3c"};

if(confidence >= 45)
return {text:"Moderate",color:"#f39c12"};

return {text:"Low",color:"#2ecc71"};

}