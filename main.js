const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;
let itineraryWindow;

// === CREATE WINDOWS ===
function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 700,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });
  mainWindow.loadFile('renderer/home.html');
  // mainWindow.webContents.openDevTools();
}

function createItineraryWindow(meal) {
  itineraryWindow = new BrowserWindow({
    width: 600,
    height: 600,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  itineraryWindow.loadFile('renderer/meal-planner.html');

  itineraryWindow.webContents.on('did-finish-load', () => {
    itineraryWindow.webContents.send('meal-selected', meal);
  });
}

ipcMain.on('open-itinerary-window', (event, meal) => {
  createItineraryWindow(meal);
});

// === FILE PATHS ===
const dataDir = path.join(__dirname, 'data');
const mealsFile = path.join(dataDir, 'meals.json');
const weeklyPlanFile = path.join(dataDir, 'weeklyPlan.json');

// Make sure data directory exists
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);

// === HELPER FUNCTION ===
function readJsonArray(filePath) {
  if (!fs.existsSync(filePath)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object') return [data];
  } catch (err) {
    console.warn(`⚠️ Failed to read ${filePath}:`, err.message);
  }
  return [];
}

// === FORBIDDEN INGREDIENTS FILTER ===
const forbiddenIngredients = [
  'pork','bacon','ham','gelatin','lard',
  "alcohol", "wine", "beer", "cider", "vodka", "rum", "whiskey", "whisky",
  "bourbon", "gin", "brandy", "tequila", "champagne", "liqueur", "sake", "sherry",
  "port", "vermouth", "mead"
];

// Helper: filter out meals containing forbidden ingredients
function filterMeals(meals) {
  return meals.filter(meal => {
    if (!meal.ingredients) return true;
    const lowerIngredients = meal.ingredients.map(i => i.toLowerCase());
    return !lowerIngredients.some(ing =>
      forbiddenIngredients.some(f => lowerIngredients.includes(f))
    );
  });
}

// === GET MEALS (fixed to handle ingredient objects safely) ===
ipcMain.handle('get-meals', async () => {
  const meals = readJsonArray(mealsFile);

  // Normalize all ingredient names so nothing breaks later
  meals.forEach(meal => {
    if (Array.isArray(meal.ingredients)) {
      meal.ingredients = meal.ingredients.map(i => {
        if (typeof i === "string") return i;
        if (i && typeof i === "object" && i.name) return i.name;
        return "";
      }).filter(Boolean);
    }
  });

  return meals;
});


// === GET WEEKLY PLAN ===
ipcMain.handle('get-weekly-plan', async () => readJsonArray(weeklyPlanFile));

// === SAVE WEEKLY PLAN ===
ipcMain.handle('save-weekly-plan', async (event, newPlan) => {
  const weeklyPlan = readJsonArray(weeklyPlanFile);
  weeklyPlan.push(newPlan);
  fs.writeFileSync(weeklyPlanFile, JSON.stringify(weeklyPlan, null, 2), 'utf8');
  return weeklyPlan;
});

// === UPDATE WEEKLY PLAN ===
ipcMain.handle('update-weekly-plan', async (event, updatedPlan) => {
  try {
    const weeklyPlan = readJsonArray(weeklyPlanFile);

    const index = weeklyPlan.findIndex(p => p.id === updatedPlan.id);
    if (index === -1) {
      console.warn(`⚠️ Meal plan not found for update: ID ${updatedPlan.id}`);
      return { success: false, message: 'Meal not found' };
    }

    weeklyPlan[index] = updatedPlan;
    fs.writeFileSync(weeklyPlanFile, JSON.stringify(weeklyPlan, null, 2), 'utf8');
    console.log('✅ Weekly plan updated:', updatedPlan);
    return { success: true };
  } catch (err) {
    console.error('❌ Error updating weekly plan:', err);
    return { success: false, message: 'Internal error' };
  }
});


// === DELETE WEEKLY PLAN ===
ipcMain.handle('delete-weekly-plan', async (event, id) => {
  let weeklyPlan = readJsonArray(weeklyPlanFile);
  weeklyPlan = weeklyPlan.filter(plan => plan.id !== id);
  fs.writeFileSync(weeklyPlanFile, JSON.stringify(weeklyPlan, null, 2), 'utf8');
  return weeklyPlan;
});

// === SAVE MEAL (Fixed to handle ingredient objects) ===
ipcMain.handle('save-meal', async (event, meal) => {
  const meals = readJsonArray(mealsFile);

  // Handle both string and object forms of ingredients safely
  const lowerIngredients = (meal.ingredients || [])
    .map(i => (typeof i === "string" ? i.toLowerCase() : i.name?.toLowerCase() || ""))
    .filter(Boolean);

  // Block saving forbidden ingredients
  const hasForbidden = forbiddenIngredients.some(f => lowerIngredients.includes(f));
  if (hasForbidden) {
    throw new Error(`❌ Meal contains forbidden ingredients (${forbiddenIngredients.join(', ')})`);
  }

  if (!meals.some(m => m.id === meal.id)) {
    meals.push(meal);
    fs.writeFileSync(mealsFile, JSON.stringify(meals, null, 2), 'utf8');
    console.log('✅ Meal saved:', meal.title);
  } else {
    console.log('⚠️ Meal already exists:', meal.title);
  }

  return meals;
});



app.whenReady().then(createMainWindow);
