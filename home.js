const { ipcRenderer } = require('electron');

// DOM
const mainPage = document.getElementById('main-page');
const plannerPage = document.getElementById('planner-page');
const aboutPage = document.getElementById('about-page');

const mainBtn = document.getElementById('main-btn');
const plannerBtn = document.getElementById('planner-btn');
const aboutBtn = document.getElementById('about-btn');

const ingredientInput = document.getElementById('ingredient-input');
const searchBtn = document.getElementById('search-btn');
const mealResults = document.getElementById('meal-results');

const mealSelect = document.getElementById('meal-select');
const daySelect = document.getElementById('day-select');
const addMealBtn = document.getElementById('add-meal-btn');
const loadPlanBtn = document.getElementById('load-plan-btn');
const tableBody = document.querySelector('#meal-table tbody');

const detailOverlay = document.getElementById('detail-overlay');
const detailClose = document.getElementById('detail-close');
const detailImage = document.getElementById('detail-image');
const detailName = document.getElementById('detail-name');
const detailInstructions = document.getElementById('detail-instructions');
const detailUsed = document.getElementById('detail-used');
const detailMissed = document.getElementById('detail-missed');

let meals = [];
let weeklyPlan = [];
let lastSearchIngredients = [];

// Forbidden ingredients
const forbiddenIngredients = [
  'pork','bacon','ham','gelatin','lard',
  "alcohol", "wine", "beer", "cider", "vodka", "rum", "whiskey", "whisky",
  "bourbon", "gin", "brandy", "tequila", "champagne", "liqueur", "sake", "sherry",
  "port", "vermouth", "mead"
];

// ===== PAGE SWITCH =====
aboutBtn.addEventListener('click', () => {
  mainPage.classList.add('hidden');
  plannerPage.classList.add('hidden');
  aboutPage.classList.remove('hidden');
});

mainBtn.addEventListener('click', () => {
  mainPage.classList.remove('hidden');
  plannerPage.classList.add('hidden');
  aboutPage.classList.add('hidden');
});

plannerBtn.addEventListener('click', async () => {
  plannerPage.classList.remove('hidden');
  mainPage.classList.add('hidden');
  aboutPage.classList.add('hidden');
  await loadSavedMeals();
  await loadWeeklyPlan();
});

window.addEventListener('DOMContentLoaded', () => {
  aboutPage.classList.remove('hidden');
  mainPage.classList.add('hidden');
  plannerPage.classList.add('hidden');
});

// ===== UTIL: safe fetch JSON =====
async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Network response not ok');
  return res.json();
}

// ===== SPOONACULAR API CONFIG =====
const API_KEY = "1b0e2eff0d6b4284b80f1cbc17c9810b"; // replace with your own if needed
const API_BASE = "https://api.spoonacular.com/recipes";

// ===== SEARCH (using Spoonacular) =====
searchBtn.addEventListener('click', async () => {
  const raw = ingredientInput.value.trim();
  if (!raw) return alert('Please enter at least one ingredient.');

  const searchIngredients = raw
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);

  lastSearchIngredients = searchIngredients.slice();

  if (searchIngredients.some(si => forbiddenIngredients.includes(si))) {
    mealResults.innerHTML = `<p class="feedback">No meals found for that ingredient.</p>`;
    return;
  }

  mealResults.innerHTML = `<p class="feedback">Loading…</p>`;
  searchBtn.disabled = true;

  try {
    const query = encodeURIComponent(searchIngredients.join(','));
    const url = `${API_BASE}/findByIngredients?apiKey=${API_KEY}&ingredients=${query}&number=20`;

    const data = await fetchJson(url);
    const mealsData = data || [];

    if (!mealsData.length) {
      mealResults.innerHTML = `<p class="feedback">No results found.</p>`;
      return;
    }

    // filter out forbidden ingredients
    const safeMeals = [];
    for (const meal of mealsData) {
      const detailUrl = `${API_BASE}/${meal.id}/information?apiKey=${API_KEY}`;
      const detail = await fetchJson(detailUrl);

      const ingredients = detail.extendedIngredients?.map(i => i.name.toLowerCase()) || [];
      const hasForbidden = ingredients.some(ing =>
        forbiddenIngredients.some(f => ing.includes(f))
      );

      if (!hasForbidden) {
        safeMeals.push({
          id: meal.id,
          title: meal.title,
          image: meal.image,
          ingredients: ingredients
        });
      }
    }

    //NO MEAL FOUND FOR THAT INGREDIENT
    if (!safeMeals.length) {
      mealResults.innerHTML = `<p class="feedback">No halal meals found for those ingredients.</p>`;
      return;
    }

    // render results
    mealResults.innerHTML = '';
    for (const meal of safeMeals) {
      const card = document.createElement('div');
      card.className = 'meal-card';
      card.innerHTML = `
        <h4 class="meal-title">${escapeHtml(meal.title)}</h4>
        <img class="meal-thumb" src="${meal.image}" alt="${escapeAttr(meal.title)}"/>
        <div class="card-buttons" style="text-align:center;">
          <button class="details-btn">Details</button>
          <button class="add-btn">Save Meal</button>
        </div>
      `;

      // DETAILS LAYOUT
      card.querySelector('.details-btn').addEventListener('click', async () => {
        try {
          const detailUrl = `${API_BASE}/${meal.id}/information?apiKey=${API_KEY}`;
          const detail = await fetchJson(detailUrl);

          const used = detail.extendedIngredients.filter(i =>
            lastSearchIngredients.some(si => i.name.toLowerCase().includes(si))
          );
          const missed = detail.extendedIngredients.filter(i =>
            !lastSearchIngredients.some(si => i.name.toLowerCase().includes(si))
          );

          detailImage.src = meal.image;
          detailName.textContent = meal.title;
          detailInstructions.textContent =
            detail.instructions || 'No instructions available.';
          detailUsed.innerHTML = used.length
            ? used.map(u => `<li>${escapeHtml(u.original)}</li>`).join('')
            : '<li>— none —</li>';
          detailMissed.innerHTML = missed.length
            ? missed.map(m => `<li>${escapeHtml(m.original)}</li>`).join('')
            : '<li>— none —</li>';

          detailOverlay.classList.remove('hidden');
          detailOverlay.setAttribute('aria-hidden', 'false');
        } catch (err) {
          console.error(err);
          alert('Failed to load details.');
        }
      });

      // ADD TO PLANNER
      card.querySelector('.add-btn').addEventListener('click', async () => {
        try {
          const detailUrl = `${API_BASE}/${meal.id}/information?apiKey=${API_KEY}`;
          const detail = await fetchJson(detailUrl);
          const ingredients = detail.extendedIngredients.map(i => ({
            name: i.name.toLowerCase(),
            display: i.original
          }));

          const mealObj = {
            id: meal.id,
            title: meal.title,
            image: meal.image,
            ingredients: ingredients
          };
          //SAVE MEAL POP OUT
          const resp = await ipcRenderer.invoke('save-meal', mealObj);
          if (resp && resp.success === false && resp.message) {
            alert(resp.message);
          } else {
            alert(`"${meal.title}" saved.`);
            await loadSavedMeals();
          }
        } catch (err) {
          console.error(err);
          alert('Failed to save meal.');
        }
      });

      mealResults.appendChild(card);
    }
  } catch (err) {
    console.error(err);
    mealResults.innerHTML = `<p class="feedback">Error fetching meals. Try again.</p>`;
  } finally {
    searchBtn.disabled = false;
  }
});

// ===== ESCAPE HELPERS =====
function escapeHtml(s) {
  return s
    ? s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
    : s;
}
function escapeAttr(s) { return escapeHtml(s); }

// ===== DETAILS overlay close =====
detailClose.addEventListener('click', () => {
  detailOverlay.classList.add('hidden');
  detailOverlay.setAttribute('aria-hidden', 'true');
});
detailOverlay.addEventListener('click', e => {
  if (e.target === detailOverlay) {
    detailOverlay.classList.add('hidden');
    detailOverlay.setAttribute('aria-hidden', 'true');
  }
});

// ===== LOAD SAVED MEALS =====
async function loadSavedMeals() {
  try {
    meals = await ipcRenderer.invoke('get-meals');
    mealSelect.innerHTML = '<option value="">-- Choose a saved meal --</option>';
    meals.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.title;
      mealSelect.appendChild(opt);
    });
  } catch (err) { console.error(err); }
}

// ===== LOAD WEEKLY PLAN =====
async function loadWeeklyPlan() {
  try {
    weeklyPlan = await ipcRenderer.invoke('get-weekly-plan');
    displayPlan();
  } catch (err) { console.error(err); }
}

/*MEAL PLANNER LAYOUT */
function displayPlan() {
  tableBody.innerHTML = '';
  if (!weeklyPlan.length) {
    tableBody.innerHTML = '<tr><td colspan="4">No meals planned yet.</td></tr>';
    return;
  }
  weeklyPlan.forEach(plan => {
    const meal = meals.find(m => m.id === plan.mealId);
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(plan.day)}</td>
      <td>${meal ? escapeHtml(meal.title) : 'Unknown'}</td>
      <td>${meal ? `<img src="${meal.image}" width="80" alt="${escapeAttr(meal.title)}">` : '-'}</td>
      <td>
        <button class="update-btn">Update</button>
        <button class="delete-btn">Delete</button>
      </td>
    `;
    /*UPDATE BUTTON FROM MEAL PLANNER */
    tr.querySelector('.update-btn').addEventListener('click', async () => {
      try {
        const days = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
        const container = document.createElement('div');
        const select = document.createElement('select');
        days.forEach(d => {
          const o = document.createElement('option'); o.value = d; o.textContent = d;
          if (d === plan.day) o.selected = true;
          select.appendChild(o);
        });
        const confirm = document.createElement('button'); confirm.textContent = 'Confirm';
        confirm.className = 'primary-btn small';
        container.appendChild(select); container.appendChild(confirm);
        tr.appendChild(container);

        confirm.addEventListener('click', async () => {
          const newDay = select.value;
          if (newDay === plan.day) { container.remove(); return; }
          const updated = { ...plan, day: newDay };
          const res = await ipcRenderer.invoke('update-weekly-plan', updated);
          if (res && res.success === false) alert(res.message || 'Update failed');
          else {
            await loadWeeklyPlan();
          }
        });
      } catch (err) { console.error(err); alert('Update failed'); }
    });

    //DELETE BUTTON FROM MEAL PLANNER
    tr.querySelector('.delete-btn').addEventListener('click', async () => {
      if (!confirm('Remove this meal?')) return;
      try {
        await ipcRenderer.invoke('delete-weekly-plan', plan.id);
        await loadWeeklyPlan();
      } catch (err) { console.error(err); alert('Delete failed'); }
    });

    tableBody.appendChild(tr);
  });
}

// ===== ADD MEAL TO WEEKLY PLAN =====
addMealBtn.addEventListener('click', async () => {
  const day = daySelect.value;
  const mealId = mealSelect.value;
  if (!day || !mealId) return alert('Select day & meal');
  try {
    const newPlan = { id: Date.now(), day, mealId: parseInt(mealId) };
    await ipcRenderer.invoke('save-weekly-plan', newPlan);
    await loadWeeklyPlan();
    daySelect.selectedIndex = 0; mealSelect.selectedIndex = 0;
  } catch (err) { console.error(err); alert('Save failed'); }
});

// ===== INITIAL LOAD =====
loadSavedMeals();
loadWeeklyPlan();
