// Free home and garden calculators published under /tools/<slug>/.
// Cards on /tools/ and the llms.txt section are generated from this list,
// so a new calculator only needs one entry here plus its inputs/script.
export default [
  {
    slug: "paint-calculator",
    name: "Paint Calculator",
    short: "How much paint for a room",
    summary: "Gallons and quarts for walls, with doors, windows, and coats counted.",
    description:
      "Free paint calculator: enter room length, width, ceiling height, doors, windows, and coats to estimate how many gallons and quarts of paint to buy.",
    dek: "Measure the room once, buy the right amount of paint the first time — no second trip, no half-used gallon drying in the garage.",
    image: "/assets/images/tool-paint-calculator",
    alt: "Living room wall freshly painted sage green with a roller, tray, and open paint can on a drop cloth",
    inputs: `
      <label>Room length (ft)<input type="number" id="length" value="12" min="1" step="0.5" inputmode="decimal"></label>
      <label>Room width (ft)<input type="number" id="width" value="10" min="1" step="0.5" inputmode="decimal"></label>
      <label>Ceiling height (ft)<input type="number" id="height" value="8" min="1" step="0.5" inputmode="decimal"></label>
      <label>Doors<input type="number" id="doors" value="1" min="0" step="1" inputmode="numeric"></label>
      <label>Windows<input type="number" id="windows" value="2" min="0" step="1" inputmode="numeric"></label>
      <label>Coats<input type="number" id="coats" value="2" min="1" step="1" inputmode="numeric"></label>
      <label>Coverage per gallon (sq ft)<input type="number" id="coverage" value="350" min="50" step="10" inputmode="numeric"></label>`,
    script: `
      var l=num("length"),w=num("width"),h=num("height"),d=num("doors"),win=num("windows"),c=num("coats"),cov=num("coverage")||350;
      var wall=2*(l+w)*h-d*21-win*15; if(wall<0)wall=0;
      var gallons=wall*c/cov;
      var buy=Math.ceil(gallons*4)/4;
      result("<strong>"+fmt(gallons,2)+" gallons</strong> of paint for "+fmt(wall,0)+" sq ft of wall, "+c+" coat"+(c===1?"":"s")+".<br>Buy <strong>"+fmt(buy,2)+" gallons</strong> (rounded up to the nearest quart) so you do not run short mid-wall.");`,
    how: [
      "Measure the room's length, width, and ceiling height in feet.",
      "Count doors and windows — the calculator subtracts about 21 sq ft per door and 15 sq ft per window.",
      "Most interior paint covers about 350 sq ft per gallon per coat; check your can and adjust the coverage if it says otherwise.",
      "Two coats is the honest default when you change color. One coat only works over a similar color with good paint.",
    ],
    faq: [
      { q: "How much paint do I need for a 12×10 room?", a: "With 8 ft ceilings, one door, and two windows, that room has about 301 sq ft of wall. Two coats at 350 sq ft per gallon need about 1.72 gallons, so buy 1.75 gallons — a gallon plus three quarts, or two gallons if you want touch-up paint left over." },
      { q: "Does this include the ceiling?", a: "No. This calculator covers the four walls only. For the ceiling, multiply length by width and divide by the coverage on the can, per coat." },
      { q: "Should I buy extra paint?", a: "A little. The result rounds up to the nearest quart, which usually leaves enough for touch-ups. Keep the leftover sealed, labeled with the room and date." },
    ],
    related: [
      { href: "/cleaning/clean-high-windows-without-ladder/", label: "How to clean high indoor windows without a ladder" },
      { href: "/tools/flooring-calculator/", label: "Flooring calculator" },
    ],
  },
  {
    slug: "mulch-calculator",
    name: "Mulch Calculator",
    short: "Bags or cubic yards for a bed",
    summary: "Cubic feet, cubic yards, and 2 cu ft bags for any garden bed depth.",
    description:
      "Free mulch calculator: enter bed length, width, and mulch depth to get cubic feet, cubic yards, and how many bags of mulch to buy.",
    dek: "Mulch is sold by volume, not by the bed. This turns your bed measurements into bags or cubic yards before you load the cart.",
    image: "/assets/images/tool-mulch-calculator",
    alt: "Garden bed with fresh dark brown wood mulch around shrubs and a wheelbarrow full of mulch beside it",
    inputs: `
      <label>Bed length (ft)<input type="number" id="length" value="20" min="1" step="0.5" inputmode="decimal"></label>
      <label>Bed width (ft)<input type="number" id="width" value="4" min="0.5" step="0.5" inputmode="decimal"></label>
      <label>Mulch depth (inches)<input type="number" id="depth" value="3" min="0.5" step="0.5" inputmode="decimal"></label>
      <label>Bag size (cu ft)<select id="bag"><option value="2" selected>2 cu ft bag</option><option value="3">3 cu ft bag</option></select></label>`,
    script: `
      var l=num("length"),w=num("width"),d=num("depth"),bag=num("bag")||2;
      var cuft=l*w*d/12, cuyd=cuft/27, bags=Math.ceil(cuft/bag);
      result("You need <strong>"+fmt(cuft,1)+" cubic feet</strong> ("+fmt(cuyd,2)+" cubic yards) of mulch.<br>That is <strong>"+bags+" bag"+(bags===1?"":"s")+"</strong> at "+bag+" cu ft per bag — or order "+fmt(Math.ceil(cuyd*2)/2,1)+" cubic yards bulk and skip the plastic.");`,
    how: [
      "Measure the bed's length and width in feet. For a curved bed, measure the longest and widest points and subtract a little.",
      "Two to three inches is the right depth for most beds. More than four inches can suffocate roots and shed water.",
      "Keep mulch a few inches away from trunks and stems — the volcano pile against a tree is how bark rots.",
      "Bulk mulch by the cubic yard is usually cheaper than bags once you pass about a yard.",
    ],
    faq: [
      { q: "How many bags of mulch do I need?", a: "Divide the cubic feet by the bag size. A 20×4 ft bed at 3 inches deep needs 20 cubic feet, which is ten 2 cu ft bags or seven 3 cu ft bags." },
      { q: "How deep should mulch be?", a: "Two to three inches after settling. Refresh with a thinner top-up each year instead of adding a full layer every spring." },
      { q: "Bags or bulk?", a: "Bags win for small beds and tight access. Bulk wins on price past roughly one cubic yard, if you have a driveway spot and a wheelbarrow." },
    ],
    related: [
      { href: "/outdoor/how-to-winterize-a-garden-hose-and-nozzle/", label: "How to winterize a garden hose and nozzle" },
      { href: "/tools/how-to-store-garden-tools-so-they-dont-rust/", label: "How to store garden tools so they don't rust" },
    ],
  },
  {
    slug: "dehumidifier-size-calculator",
    name: "Dehumidifier Size Calculator",
    short: "Pints per day for your room",
    summary: "The right pints-per-day size for a closet, bathroom, bedroom, or basement.",
    description:
      "Free dehumidifier size calculator: enter room size and how damp it feels to estimate the pints-per-day capacity you need.",
    dek: "Too small and it runs all day without drying anything. Too big and you paid for capacity you never use. Size it to the room and the dampness.",
    image: "/assets/images/guide-best-mini-dehumidifier",
    alt: "Compact mini dehumidifier on a bathroom counter pulling moisture from the air",
    inputs: `
      <label>Room size (sq ft)<input type="number" id="sqft" value="300" min="20" step="10" inputmode="numeric"></label>
      <label>How damp is it?<select id="damp">
        <option value="0">Moderately damp — musty smell sometimes</option>
        <option value="1" selected>Very damp — damp smell, feels clammy</option>
        <option value="2">Wet — visible moisture, wet spots</option>
        <option value="3">Extremely wet — standing water or laundry drying indoors</option>
      </select></label>`,
    script: `
      var sq=num("sqft"), damp=num("damp");
      var base = sq<=500?10 : sq<=1000?14 : sq<=1500?18 : sq<=2000?22 : sq<=2500?26 : 30;
      var pints = base + damp*4;
      var kind = pints<=16 ? "A compact or mini dehumidifier can handle this — check the tank size so you are not emptying it twice a day."
        : pints<=30 ? "Look at a mid-size portable dehumidifier with a humidistat, and a drain hose if there is a sink or floor drain nearby."
        : "This is full-size territory: a large portable or whole-home unit with continuous drainage, not a countertop mini.";
      result("Aim for about <strong>"+pints+" pints per day</strong> of capacity for "+fmt(sq,0)+" sq ft.<br>"+kind);`,
    how: [
      "Measure the room: length times width gives square feet. For a basement, use the whole open area, not one corner.",
      "Be honest about dampness. A musty smell alone is moderate; condensation on walls or windows means very damp or wet.",
      "Capacity is rated in pints of water removed per day. Bigger is not automatically better — an oversized unit short-cycles and can leave the air clammy.",
      "A humidistat set near 45–50% keeps the unit from running longer than it needs to.",
    ],
    faq: [
      { q: "What size dehumidifier do I need for a 300 sq ft room?", a: "About 10 pints per day if it is only moderately damp, and around 14 pints if it feels clammy with a damp smell. A mini unit can work at this size if its real rating matches." },
      { q: "Do mini dehumidifiers actually work?", a: "In a closet, small bathroom, or RV, yes — the space is small enough for their limited capacity. In a full basement they mostly make noise. Our mini dehumidifier guide walks through the sizing honestly." },
      { q: "Where should the humidity sit?", a: "Around 45–50% indoors is the usual target: dry enough to discourage mold and dust mites, not so dry that wood and skin complain." },
    ],
    related: [
      { href: "/outdoor/best-mini-dehumidifier/", label: "Best mini dehumidifier: how to size one" },
      { href: "/outdoor/do-portable-evaporative-coolers-work/", label: "Do portable evaporative coolers actually work?" },
    ],
  },
  {
    slug: "electricity-cost-calculator",
    name: "Electricity Cost Calculator",
    short: "What an appliance costs to run",
    summary: "Cost per day, month, and year from watts, hours, and your electric rate.",
    description:
      "Free electricity cost calculator: enter watts, hours of use per day, and your price per kWh to see what any appliance costs to run.",
    dek: "A 1,500-watt heater and a 60-watt fan live in different worlds. This shows what any appliance actually adds to the bill.",
    image: "/assets/images/guide-do-ceramic-heaters-use-a-lot-of-electricity",
    alt: "Ceramic plug-in space heater warming a small room beside a sofa",
    inputs: `
      <label>Appliance power (watts)<input type="number" id="watts" value="1500" min="1" step="10" inputmode="numeric"></label>
      <label>Hours used per day<input type="number" id="hours" value="8" min="0" step="0.5" inputmode="decimal"></label>
      <label>Days used per month<input type="number" id="days" value="30" min="1" step="1" inputmode="numeric"></label>
      <label>Electricity price (cents per kWh)<input type="number" id="rate" value="17" min="1" step="0.5" inputmode="decimal"></label>`,
    script: `
      var w=num("watts"),h=num("hours"),d=num("days"),rate=num("rate")/100;
      var kwhDay=w/1000*h, costDay=kwhDay*rate, costMonth=costDay*d, costYear=costMonth*12;
      result("That is <strong>"+fmt(kwhDay,2)+" kWh per day</strong>, costing about <strong>$"+fmt(costDay,2)+" a day</strong>.<br>Over a month: <strong>$"+fmt(costMonth,2)+"</strong>. Over a year at this pace: <strong>$"+fmt(costYear,2)+"</strong>.");`,
    how: [
      "Find the watts on the appliance label, the box, or the manual. Heaters are usually 1,500 W on high; a ceiling fan is closer to 60 W.",
      "Use honest hours. A heater that cycles on a thermostat does not draw full power the whole time it is plugged in — half the hours is a fairer guess.",
      "Your price per kWh is on your electric bill. The U.S. residential average sits in the high teens of cents, but yours is the number that counts.",
      "Cost scales in a straight line: half the watts or half the hours is half the bill.",
    ],
    faq: [
      { q: "How much does a 1,500-watt heater cost to run?", a: "At 17 cents per kWh, eight hours a day, it uses 12 kWh and costs about $2.04 a day, or roughly $61 a month. A thermostat that cycles it half the time cuts that to about $30." },
      { q: "Where do I find my electricity price?", a: "On your bill, as the price per kWh — or divide the total bill by the kWh used for an all-in rate that includes fees and taxes." },
      { q: "Does standby power matter?", a: "A little, across many devices. Anything drawing 5 W around the clock costs about $7.50 a year at 17 cents per kWh. Heaters, dryers, and air conditioning are where the real money goes." },
    ],
    related: [
      { href: "/outdoor/do-ceramic-heaters-use-a-lot-of-electricity/", label: "Do ceramic heaters use a lot of electricity?" },
      { href: "/outdoor/are-plug-in-space-heaters-safe/", label: "Are plug-in space heaters safe?" },
    ],
  },
  {
    slug: "flooring-calculator",
    name: "Flooring Calculator",
    short: "Square feet and boxes to buy",
    summary: "Floor area with waste allowance, converted into boxes of flooring.",
    description:
      "Free flooring calculator: enter room length and width, waste percentage, and box coverage to get square feet and how many boxes to buy.",
    dek: "Flooring is sold by the box and cut to fit the room. The waste allowance is the difference between finishing Saturday and waiting for a second shipment.",
    image: "/assets/images/tool-flooring-calculator",
    alt: "Light oak laminate flooring being installed in a bright room with stacked flooring boxes and a tape measure",
    inputs: `
      <label>Room length (ft)<input type="number" id="length" value="14" min="1" step="0.5" inputmode="decimal"></label>
      <label>Room width (ft)<input type="number" id="width" value="11" min="1" step="0.5" inputmode="decimal"></label>
      <label>Waste allowance (%)<input type="number" id="waste" value="10" min="0" step="1" inputmode="numeric"></label>
      <label>Coverage per box (sq ft)<input type="number" id="box" value="20" min="1" step="0.5" inputmode="decimal"></label>`,
    script: `
      var l=num("length"),w=num("width"),waste=num("waste"),box=num("box")||20;
      var area=l*w, total=area*(1+waste/100), boxes=Math.ceil(total/box);
      result("The room is <strong>"+fmt(area,0)+" sq ft</strong>; with "+waste+"% waste, plan on <strong>"+fmt(total,0)+" sq ft</strong>.<br>Buy <strong>"+boxes+" box"+(boxes===1?"":"es")+"</strong> at "+box+" sq ft per box, and keep the leftovers for future repairs.");`,
    how: [
      "Measure length and width at the widest points, including closets and alcoves you plan to floor.",
      "Ten percent waste is standard for a rectangular room with straight-laid planks. Diagonal patterns and herringbone want 15% or more.",
      "Box coverage is printed on the carton — laminate and vinyl plank boxes often cover around 20 sq ft, but check yours.",
      "Buy all boxes at once so the dye lot matches, and keep one box of leftovers for the day a plank gets damaged.",
    ],
    faq: [
      { q: "How much extra flooring should I buy?", a: "Ten percent over the room area for a simple rectangle, 15% for diagonal or herringbone layouts, and more for rooms with many cuts around cabinets and doorways." },
      { q: "How many boxes for a 14×11 ft room?", a: "That is 154 sq ft, or about 169 sq ft with 10% waste. At 20 sq ft per box, buy nine boxes." },
      { q: "Should I subtract cabinets and islands?", a: "Only if the flooring truly stops there. Floating floors usually run under appliances but not under fixed cabinets — measure what will actually be covered." },
    ],
    related: [
      { href: "/tools/paint-calculator/", label: "Paint calculator" },
      { href: "/cleaning/how-to-clean-patio-pavers-with-a-garden-hose/", label: "How to clean patio pavers with a garden hose" },
    ],
  },
  {
    slug: "garden-hose-water-usage-calculator",
    name: "Garden Hose Water Usage Calculator",
    short: "Gallons per watering session",
    summary: "Gallons per session, week, and month from hose flow and minutes of watering.",
    description:
      "Free garden hose water usage calculator: enter hose flow in gallons per minute and minutes of watering to see gallons used per session, week, and month.",
    dek: "A hose feels free until the water bill arrives. This turns flow and minutes into gallons, so you can water the garden on purpose.",
    image: "/assets/images/guide-hose",
    alt: "Brass outdoor spigot and garden hose nozzle rinsing damp brick pavers",
    inputs: `
      <label>Hose flow (gallons per minute)<input type="number" id="gpm" value="6" min="0.5" step="0.5" inputmode="decimal"></label>
      <label>Minutes per session<input type="number" id="minutes" value="20" min="1" step="1" inputmode="numeric"></label>
      <label>Sessions per week<input type="number" id="sessions" value="3" min="1" step="1" inputmode="numeric"></label>
      <label>Water price ($ per 1,000 gallons, optional)<input type="number" id="price" value="0" min="0" step="0.5" inputmode="decimal"></label>`,
    script: `
      var gpm=num("gpm"),min=num("minutes"),s=num("sessions"),price=num("price");
      var session=gpm*min, week=session*s, month=week*4.33;
      var cost = price>0 ? "<br>At $"+fmt(price,2)+" per 1,000 gallons, that is about <strong>$"+fmt(month/1000*price,2)+" a month</strong>." : "";
      result("One session uses <strong>"+fmt(session,0)+" gallons</strong>.<br>Per week: <strong>"+fmt(week,0)+" gallons</strong>. Per month: <strong>"+fmt(month,0)+" gallons</strong>."+cost);`,
    how: [
      "Measure your flow with a bucket: time how long the hose takes to fill a 5-gallon bucket, then divide 5 by the minutes. Most garden hoses run 5–10 gallons per minute wide open, less through a nozzle.",
      "A spray nozzle on a gentle setting uses far less than an open hose end — that is the whole point of the nozzle.",
      "Water early in the morning so less of it evaporates before it reaches the roots.",
      "Deep and less often beats a light sprinkle every day for most lawns and beds.",
    ],
    faq: [
      { q: "How much water does a garden hose use in 20 minutes?", a: "At a typical 6 gallons per minute, about 120 gallons. Wide open at 10 gpm, the same 20 minutes is 200 gallons." },
      { q: "How do I measure my hose flow?", a: "Fill a 5-gallon bucket with the hose at your usual setting and time it. Five gallons in 50 seconds is 6 gallons per minute." },
      { q: "Does a nozzle save water?", a: "Yes, when it lets you put water where it belongs and shut off between plants instead of letting the hose run. Our nozzle guide separates a focused rinse from pressure-washer claims." },
    ],
    related: [
      { href: "/cleaning/garden-hose-pressure-nozzle/", label: "Do garden hose “pressure” nozzles actually work?" },
      { href: "/outdoor/how-to-winterize-a-garden-hose-and-nozzle/", label: "How to winterize a garden hose and nozzle" },
    ],
  },
];
