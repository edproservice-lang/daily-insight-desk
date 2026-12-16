// Free home and garden calculators published under /tools/<slug>/.
// Cards on /tools/ and the llms.txt section are generated from this list,
// so a new calculator only needs one entry here plus its inputs/script.
export default [
  {
    slug: "paint-calculator",
    banners: [{ product: "ionclear", variant: "intro" }],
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
    banners: [{ product: "seesprox", variant: "intro" }, { product: "repelnest", variant: "end" }],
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
    banners: [{ product: "drydon", variant: "intro" }, { product: "aircooler", variant: "end" }],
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
    banners: [{ product: "warmmio", variant: "intro" }, { product: "aircooler", variant: "end" }],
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
    banners: [{ product: "ionclear", variant: "intro" }],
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
    banners: [{ product: "jetstrike", variant: "intro" }, { product: "seesprox", variant: "end" }],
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
  {
    slug: "btu-calculator",
    banners: [{ product: "aircooler", variant: "intro" }, { product: "warmmio", variant: "end" }],
    name: "BTU Calculator",
    short: "Air conditioner size for a room",
    summary: "BTU per hour for cooling or heating, adjusted for ceiling height, sun, people, and kitchen heat.",
    description:
      "Free BTU calculator: enter room size, ceiling height, sun exposure, and occupants to estimate the BTU per hour an air conditioner or heater needs.",
    dek: "An undersized air conditioner runs all day and never catches up. An oversized one short-cycles and leaves the room clammy. Size it to the room first.",
    image: "/assets/images/tool-btu-calculator",
    alt: "Window air conditioner cooling a sunny living room with a sofa and houseplants",
    inputs: `
      <label>Room size (sq ft)<input type="number" id="sqft" value="300" min="20" step="10" inputmode="numeric"></label>
      <label>Ceiling height (ft)<input type="number" id="height" value="8" min="6" step="0.5" inputmode="decimal"></label>
      <label>Sun exposure<select id="sun"><option value="0.9">Mostly shaded</option><option value="1" selected>Average sun</option><option value="1.1">Very sunny</option></select></label>
      <label>People usually in the room<input type="number" id="people" value="2" min="0" step="1" inputmode="numeric"></label>
      <label>Kitchen heat?<select id="kitchen"><option value="0" selected>No</option><option value="4000">Yes, it is a kitchen</option></select></label>`,
    script: `
      var sq=num("sqft"),h=num("height")||8,sun=num("sun")||1,p=num("people"),k=num("kitchen");
      var btu=sq*20*(h/8)*sun+Math.max(0,p-2)*600+k;
      var buy=Math.ceil(btu/1000)*1000;
      result("Aim for about <strong>"+fmt(btu,0)+" BTU per hour</strong> — shop for a unit rated near <strong>"+fmt(buy,0)+" BTU</strong>.<br>That is roughly "+fmt(btu/12000,2)+" tons of cooling, or about "+fmt(btu/3.412,0)+" watts of electric heat for the same room.");`,
    how: [
      "Measure the room: length times width gives square feet. Open-plan spaces count as one room.",
      "The starting rule is about 20 BTU per square foot with 8 ft ceilings; taller ceilings add volume, so the calculator scales for height.",
      "Add capacity for strong afternoon sun, extra people, and kitchen heat — each regular occupant past two adds about 600 BTU.",
      "This is a sizing estimate, not a Manual J load calculation. Insulation, window quality, and climate move the real number.",
    ],
    faq: [
      { q: "How many BTU do I need for a 300 sq ft room?", a: "About 6,000 BTU per hour with 8 ft ceilings and average sun. A very sunny room or a kitchen pushes that toward 7,000–10,000 BTU." },
      { q: "Is bigger always better for an air conditioner?", a: "No. An oversized unit cools the air fast, shuts off, and never runs long enough to pull humidity out, so the room feels cold and clammy." },
      { q: "How do BTU convert to heater watts?", a: "Divide BTU per hour by 3.412. A 6,000 BTU need is about 1,760 watts of electric heat — a little more than one standard 1,500-watt space heater." },
    ],
    related: [
      { href: "/outdoor/do-portable-evaporative-coolers-work/", label: "Do portable evaporative coolers actually work?" },
      { href: "/outdoor/best-space-heater-for-small-room/", label: "Best space heater for a small room" },
      { href: "/tools/electricity-cost-calculator/", label: "Electricity cost calculator" },
    ],
  },
  {
    slug: "tile-calculator",
    banners: [{ product: "ionclear", variant: "intro" }, { product: "fuugu", variant: "end" }],
    name: "Tile Calculator",
    short: "Tiles and boxes for a floor or wall",
    summary: "Tile count and boxes to buy from room size, tile size, and a waste allowance.",
    description:
      "Free tile calculator: enter the area and tile dimensions to estimate how many tiles and boxes you need, including waste for cuts.",
    dek: "Tiles break, cuts go wrong, and dye lots change between shipments. The waste allowance is what keeps a tile job from stalling one box short.",
    image: "/assets/images/tool-tile-calculator",
    alt: "Hands laying large ceramic floor tiles with spacers, a trowel, and a level",
    inputs: `
      <label>Area length (ft)<input type="number" id="length" value="10" min="1" step="0.5" inputmode="decimal"></label>
      <label>Area width (ft)<input type="number" id="width" value="8" min="1" step="0.5" inputmode="decimal"></label>
      <label>Tile length (inches)<input type="number" id="tl" value="12" min="1" step="1" inputmode="decimal"></label>
      <label>Tile width (inches)<input type="number" id="tw" value="12" min="1" step="1" inputmode="decimal"></label>
      <label>Waste allowance (%)<input type="number" id="waste" value="10" min="0" step="1" inputmode="numeric"></label>
      <label>Tiles per box<input type="number" id="perbox" value="10" min="1" step="1" inputmode="numeric"></label>`,
    script: `
      var area=num("length")*num("width"),tl=num("tl")||12,tw=num("tw")||12,waste=num("waste"),per=num("perbox")||10;
      var tiles=Math.ceil(area*144/(tl*tw)*(1+waste/100));
      var boxes=Math.ceil(tiles/per);
      result("For "+fmt(area,0)+" sq ft you need about <strong>"+tiles+" tiles</strong> including "+waste+"% waste.<br>Buy <strong>"+boxes+" box"+(boxes===1?"":"es")+"</strong> at "+per+" tiles per box, and keep the leftovers for future repairs.");`,
    how: [
      "Measure the floor or wall length and width in feet. For an L-shaped area, split it into rectangles and add them.",
      "Enter the tile size in inches exactly as printed on the box — a nominal 12×12 tile is often slightly smaller, which the grout joints absorb.",
      "Ten percent waste suits a straight layout. Diagonal patterns, herringbone, and lots of cuts want 15–20%.",
      "Buy every box at once so the dye lot matches, and store a few spare tiles where you will find them in five years.",
    ],
    faq: [
      { q: "How many 12×12 tiles for an 80 sq ft floor?", a: "Eighty tiles cover it exactly, and about 88 with 10% waste for cuts and breakage. At ten tiles per box, buy nine boxes." },
      { q: "How much extra tile should I buy?", a: "Ten percent for a simple straight lay, 15% for diagonal, and up to 20% for herringbone or a room full of obstacles." },
      { q: "Does this calculator include grout and thinset?", a: "No — grout and mortar coverage depend on joint width, tile thickness, and trowel size. The bags print coverage charts; bring your square footage and tile size to that chart." },
    ],
    related: [
      { href: "/tools/flooring-calculator/", label: "Flooring calculator" },
      { href: "/cleaning/how-to-clean-patio-pavers-with-a-garden-hose/", label: "How to clean patio pavers with a garden hose" },
    ],
  },
  {
    slug: "concrete-bag-calculator",
    banners: [{ product: "jetstrike", variant: "intro" }, { product: "seesprox", variant: "end" }],
    name: "Concrete Bag Calculator",
    short: "Bags of mix for a slab",
    summary: "Cubic yards and 40, 60, or 80 lb bags of concrete mix for a slab, pad, or footing.",
    description:
      "Free concrete bag calculator: enter slab length, width, and thickness to get cubic yards and how many bags of concrete mix to buy.",
    dek: "Concrete is unforgiving about running short mid-pour. Count the bags before the mixer starts, not while the first batch is setting.",
    image: "/assets/images/tool-concrete-bag-calculator",
    alt: "Bags of concrete mix beside a freshly poured small patio slab and a wheelbarrow",
    inputs: `
      <label>Slab length (ft)<input type="number" id="length" value="10" min="1" step="0.5" inputmode="decimal"></label>
      <label>Slab width (ft)<input type="number" id="width" value="10" min="1" step="0.5" inputmode="decimal"></label>
      <label>Thickness (inches)<input type="number" id="thick" value="4" min="1" step="0.5" inputmode="decimal"></label>
      <label>Bag size<select id="bag"><option value="0.3">40 lb bag (about 0.30 cu ft)</option><option value="0.45" selected>60 lb bag (about 0.45 cu ft)</option><option value="0.6">80 lb bag (about 0.60 cu ft)</option></select></label>
      <label>Waste allowance (%)<input type="number" id="waste" value="10" min="0" step="1" inputmode="numeric"></label>`,
    script: `
      var cuft=num("length")*num("width")*num("thick")/12,yieldPer=num("bag")||0.45,waste=num("waste");
      var bags=Math.ceil(cuft*(1+waste/100)/yieldPer);
      result("The slab is <strong>"+fmt(cuft,1)+" cubic feet</strong> ("+fmt(cuft/27,2)+" cubic yards) of concrete.<br>With "+waste+"% waste, buy <strong>"+bags+" bags</strong>. Past about a cubic yard, a ready-mix truck usually beats mixing bags.");`,
    how: [
      "Measure the slab length and width in feet and the thickness in inches. Four inches is standard for a patio or walkway.",
      "Bag yield is printed on the bag: roughly 0.30 cu ft for 40 lb, 0.45 for 60 lb, and 0.60 for 80 lb.",
      "Add waste for uneven ground, spillage, and forms that bow a little. Ten percent is a sane default.",
      "Uneven subgrade is the silent volume thief — a slab that is 5 inches thick in spots uses a quarter more concrete than planned.",
    ],
    faq: [
      { q: "How many 60 lb bags for a 10×10 ft slab?", a: "At 4 inches thick that slab is about 33 cubic feet, or 1.23 cubic yards. With 10% waste, that is about 82 bags of 60 lb mix — enough that ready-mix is worth pricing." },
      { q: "How thick should a patio slab be?", a: "Four inches over compacted gravel is the usual residential standard. Driveways and heavy loads want more, and local code may say so too." },
      { q: "Bags or ready-mix?", a: "Bags suit small pads and posts. Once you pass roughly one cubic yard, ready-mix is faster, more consistent, and often cheaper than dozens of bags." },
    ],
    related: [
      { href: "/tools/paver-calculator/", label: "Paver calculator" },
      { href: "/cleaning/how-to-clean-patio-pavers-with-a-garden-hose/", label: "How to clean patio pavers with a garden hose" },
    ],
  },
  {
    slug: "wallpaper-calculator",
    banners: [{ product: "ionclear", variant: "intro" }],
    name: "Wallpaper Calculator",
    short: "Rolls for a room or accent wall",
    summary: "Rolls to buy from wall area, roll coverage, and a pattern-matching allowance.",
    description:
      "Free wallpaper calculator: enter room size and roll coverage to estimate how many rolls of wallpaper you need, including pattern waste.",
    dek: "Running out of wallpaper with one strip left is worse than running out of paint — the next roll may be a different dye lot. Count first.",
    image: "/assets/images/tool-wallpaper-calculator",
    alt: "Wallpaper roll beside a partly papered bedroom wall with a subtle botanical pattern",
    inputs: `
      <label>Room length (ft)<input type="number" id="length" value="12" min="1" step="0.5" inputmode="decimal"></label>
      <label>Room width (ft)<input type="number" id="width" value="10" min="1" step="0.5" inputmode="decimal"></label>
      <label>Ceiling height (ft)<input type="number" id="height" value="8" min="1" step="0.5" inputmode="decimal"></label>
      <label>Doors<input type="number" id="doors" value="1" min="0" step="1" inputmode="numeric"></label>
      <label>Windows<input type="number" id="windows" value="2" min="0" step="1" inputmode="numeric"></label>
      <label>Coverage per roll (sq ft)<input type="number" id="coverage" value="56" min="10" step="1" inputmode="numeric"></label>
      <label>Pattern waste (%)<input type="number" id="waste" value="15" min="0" step="1" inputmode="numeric"></label>`,
    script: `
      var wall=2*(num("length")+num("width"))*num("height")-num("doors")*21-num("windows")*15;
      if(wall<0)wall=0;
      var cov=num("coverage")||56,waste=num("waste");
      var rolls=Math.ceil(wall*(1+waste/100)/cov);
      result("You have about <strong>"+fmt(wall,0)+" sq ft</strong> of wall to paper.<br>Buy <strong>"+rolls+" roll"+(rolls===1?"":"s")+"</strong> at "+cov+" sq ft per roll, including "+waste+"% for pattern matching and trimming. Check the dye lot matches on every roll.");`,
    how: [
      "Measure the room length, width, and ceiling height. For one accent wall, enter that wall as the length and a width of zero is not allowed — instead halve the result, or measure the single wall and treat it as two short walls.",
      "Roll coverage is printed on the label. A common double roll covers about 56 sq ft before pattern waste.",
      "Large pattern repeats waste more: 15% is a fair default, and bold repeats can want 25%.",
      "Order every roll in one batch and confirm the dye lot number matches before you open the first one.",
    ],
    faq: [
      { q: "How many rolls for a 12×10 ft room?", a: "With 8 ft ceilings, one door, and two windows, that is about 301 sq ft of wall. At 56 sq ft per double roll with 15% pattern waste, buy seven rolls." },
      { q: "What is a double roll?", a: "Most wallpaper is sold as a double roll — one physical roll containing two single-roll lengths. Coverage on the label is what matters, not the name." },
      { q: "Can I return unopened rolls?", a: "Often yes, which is another reason to buy one extra roll rather than risk a dye-lot mismatch later. Keep the receipt and leave spares sealed." },
    ],
    related: [
      { href: "/tools/paint-calculator/", label: "Paint calculator" },
      { href: "/cleaning/clean-high-windows-without-ladder/", label: "How to clean high indoor windows without a ladder" },
    ],
  },
  {
    slug: "soil-compost-calculator",
    banners: [{ product: "repelnest", variant: "intro" }, { product: "seesprox", variant: "end" }],
    name: "Soil and Compost Calculator",
    short: "Cubic yards and bags for a bed",
    summary: "Soil or compost volume in cubic feet and yards, plus bags, for raised beds and garden beds.",
    description:
      "Free soil and compost calculator: enter bed length, width, and depth to get cubic feet, cubic yards, and bags of soil or compost to buy.",
    dek: "A raised bed swallows far more soil than it looks like it should. This turns bed dimensions into yards and bags before you order.",
    image: "/assets/images/tool-soil-compost-calculator",
    alt: "Raised garden bed being filled with dark compost, with a shovel and wheelbarrow",
    inputs: `
      <label>Bed length (ft)<input type="number" id="length" value="8" min="1" step="0.5" inputmode="decimal"></label>
      <label>Bed width (ft)<input type="number" id="width" value="4" min="0.5" step="0.5" inputmode="decimal"></label>
      <label>Fill depth (inches)<input type="number" id="depth" value="12" min="1" step="1" inputmode="decimal"></label>
      <label>Bag size (cu ft)<select id="bag"><option value="1">1 cu ft bag</option><option value="1.5" selected>1.5 cu ft bag</option><option value="2">2 cu ft bag</option></select></label>`,
    script: `
      var cuft=num("length")*num("width")*num("depth")/12,bag=num("bag")||1.5;
      var bags=Math.ceil(cuft/bag);
      result("You need <strong>"+fmt(cuft,1)+" cubic feet</strong> ("+fmt(cuft/27,2)+" cubic yards) of soil or compost.<br>That is <strong>"+bags+" bags</strong> at "+bag+" cu ft per bag. Soil settles after watering, so a small top-up later is normal.");`,
    how: [
      "Measure the inside of the bed, not the outside boards, for length and width.",
      "Depth is how much fill you are adding: a full 12-inch raised bed, or a 2-inch compost top-dressing on an existing bed.",
      "Bulk soil by the cubic yard is much cheaper than bags once you pass about a yard — one yard fills roughly 27 cubic feet.",
      "Fill, water deeply, then top up. Fresh soil settles noticeably in the first week.",
    ],
    faq: [
      { q: "How much soil for an 8×4 ft raised bed?", a: "At 12 inches deep, about 32 cubic feet — just over one cubic yard, or roughly 22 bags of 1.5 cu ft soil." },
      { q: "How much compost for top-dressing?", a: "One to two inches over the bed is the usual annual refresh. An 8×4 bed at 2 inches needs about 5.3 cubic feet, or four 1.5 cu ft bags." },
      { q: "Bags or bulk soil?", a: "Bags are clean and easy for one small bed. Bulk wins on price for several beds, if you have somewhere for the pile to land." },
    ],
    related: [
      { href: "/tools/mulch-calculator/", label: "Mulch calculator" },
      { href: "/tools/rain-barrel-savings-calculator/", label: "Rain barrel savings calculator" },
    ],
  },
  {
    slug: "grass-seed-calculator",
    banners: [{ product: "seesprox", variant: "intro" }, { product: "repelnest", variant: "end" }],
    name: "Grass Seed Calculator",
    short: "Pounds of seed for your lawn",
    summary: "Pounds of grass seed for overseeding or a new lawn, from lawn area and seeding rate.",
    description:
      "Free grass seed calculator: enter lawn area and whether you are overseeding or starting new to estimate pounds of grass seed to buy.",
    dek: "Too little seed leaves a thin lawn weeds move into. Too much wastes money and crowds seedlings. The bag rate exists for a reason.",
    image: "/assets/images/tool-grass-seed-calculator",
    alt: "Handheld spreader scattering grass seed over a green lawn",
    inputs: `
      <label>Lawn area (sq ft)<input type="number" id="area" value="5000" min="100" step="100" inputmode="numeric"></label>
      <label>Job type<select id="rate"><option value="4" selected>Overseeding thin lawn (about 4 lb per 1,000 sq ft)</option><option value="8">New lawn / bare soil (about 8 lb per 1,000 sq ft)</option></select></label>
      <label>Bag size (lb)<input type="number" id="bag" value="10" min="1" step="1" inputmode="numeric"></label>`,
    script: `
      var area=num("area"),rate=num("rate")||4,bag=num("bag")||10;
      var lb=area/1000*rate;
      var bags=Math.ceil(lb/bag);
      result("You need about <strong>"+fmt(lb,1)+" lb of grass seed</strong> for "+fmt(area,0)+" sq ft.<br>Buy <strong>"+bags+" bag"+(bags===1?"":"s")+"</strong> at "+bag+" lb per bag. Always check the seeding rate printed on your seed bag — species differ.");`,
    how: [
      "Measure the lawn area, or pace it off: length times width for each section, minus beds and paths.",
      "Overseeding a thin lawn takes roughly half the seed of starting from bare soil.",
      "Rates vary by species — fine fescue and Kentucky bluegrass seed far lighter than tall fescue or ryegrass. The bag label rate beats any general calculator.",
      "Split the seed in half and spread in two passes at right angles for even coverage.",
    ],
    faq: [
      { q: "How much grass seed for 5,000 sq ft?", a: "About 20 lb to overseed a thin lawn at 4 lb per 1,000 sq ft, and about 40 lb for a new lawn at 8 lb per 1,000 sq ft. Check your bag's rate first." },
      { q: "Can I put down too much seed?", a: "Yes. Overcrowded seedlings compete for light and water and thin themselves out, so the extra seed buys nothing." },
      { q: "When should I overseed?", a: "Early fall is the classic window for cool-season lawns: warm soil, cooler air, and fewer weeds competing with seedlings." },
    ],
    related: [
      { href: "/tools/fertilizer-calculator/", label: "Fertilizer calculator" },
      { href: "/tools/garden-hose-water-usage-calculator/", label: "Garden hose water usage calculator" },
    ],
  },
  {
    slug: "fertilizer-calculator",
    banners: [{ product: "seesprox", variant: "intro" }, { product: "repelnest", variant: "end" }],
    name: "Fertilizer Calculator",
    short: "Pounds of product from the bag analysis",
    summary: "How much fertilizer product to spread, from lawn area, nitrogen rate, and the N-P-K analysis on the bag.",
    description:
      "Free fertilizer calculator: enter lawn area, target nitrogen rate, and the nitrogen percentage on the bag to get pounds of fertilizer to apply.",
    dek: "The big numbers on a fertilizer bag are percentages, not pounds. This converts the nitrogen your lawn needs into product you can weigh.",
    image: "/assets/images/tool-fertilizer-calculator",
    alt: "Lawn fertilizer spreader and a plain fertilizer bag on a healthy green lawn",
    inputs: `
      <label>Lawn area (sq ft)<input type="number" id="area" value="5000" min="100" step="100" inputmode="numeric"></label>
      <label>Nitrogen rate (lb N per 1,000 sq ft)<input type="number" id="rate" value="1" min="0.1" step="0.25" inputmode="decimal"></label>
      <label>Nitrogen on the bag (% — first N-P-K number)<input type="number" id="pct" value="24" min="1" step="1" inputmode="numeric"></label>
      <label>Bag size (lb)<input type="number" id="bag" value="15" min="1" step="1" inputmode="numeric"></label>`,
    script: `
      var area=num("area"),rate=num("rate"),pct=num("pct")||24,bag=num("bag")||15;
      var product=area/1000*rate/(pct/100);
      var bags=Math.ceil(product/bag);
      result("Spread about <strong>"+fmt(product,1)+" lb of fertilizer</strong> over "+fmt(area,0)+" sq ft to apply "+rate+" lb of nitrogen per 1,000 sq ft.<br>That is <strong>"+bags+" bag"+(bags===1?"":"s")+"</strong> at "+bag+" lb per bag. Set the spreader by the bag's chart, then weigh what is left to check your pace.");`,
    how: [
      "The first number in the N-P-K analysis is nitrogen percentage by weight. A 24-0-11 bag is 24% nitrogen.",
      "A common single application is about 1 lb of actual nitrogen per 1,000 sq ft; follow the bag and local rules, which may limit timing and rates.",
      "Divide the nitrogen you want by the percentage to get product weight — that is the whole calculation.",
      "Calibrate with a scale: weigh the spreader before and after a measured area instead of trusting the dial alone.",
    ],
    faq: [
      { q: "How much 24% nitrogen fertilizer for 5,000 sq ft?", a: "At 1 lb of nitrogen per 1,000 sq ft, you need 5 lb of nitrogen, which is about 20.8 lb of a 24% product." },
      { q: "What do the three numbers on the bag mean?", a: "Nitrogen, phosphorus, and potassium percentages by weight, in that order. This calculator uses the first number." },
      { q: "Can too much fertilizer hurt the lawn?", a: "Yes — excess nitrogen can burn grass and wash into waterways. More is not better; the label rate is the ceiling, not a suggestion to beat." },
    ],
    related: [
      { href: "/tools/grass-seed-calculator/", label: "Grass seed calculator" },
      { href: "/tools/soil-compost-calculator/", label: "Soil and compost calculator" },
    ],
  },
  {
    slug: "curtain-size-calculator",
    banners: [{ product: "rowelle", variant: "intro" }, { product: "windobotz", variant: "end" }],
    name: "Curtain Size Calculator",
    short: "Panel width and length that fit",
    summary: "Curtain rod width, total fabric width, panel width, and drop length from your window measurements.",
    description:
      "Free curtain size calculator: enter window width and height, fullness, and panel count to get rod width, panel width, and curtain length.",
    dek: "Curtains that barely cover the glass look like a mistake and block the light when open. Width for fullness and stack-back is the whole trick.",
    image: "/assets/images/tool-curtain-size-calculator",
    alt: "Floor-length linen curtains on a wide living room window with a curtain rod",
    inputs: `
      <label>Window width including trim (inches)<input type="number" id="width" value="60" min="12" step="1" inputmode="numeric"></label>
      <label>Window height (inches)<input type="number" id="height" value="60" min="12" step="1" inputmode="numeric"></label>
      <label>Rod extension each side (inches)<input type="number" id="ext" value="8" min="0" step="1" inputmode="numeric"></label>
      <label>Mount height above window (inches)<input type="number" id="above" value="6" min="0" step="1" inputmode="numeric"></label>
      <label>Fullness<select id="full"><option value="1.5">1.5× — flat, modern</option><option value="2" selected>2× — standard fullness</option><option value="2.5">2.5× — lush</option></select></label>
      <label>Panels<input type="number" id="panels" value="2" min="1" step="1" inputmode="numeric"></label>`,
    script: `
      var w=num("width"),h=num("height"),ext=num("ext"),above=num("above"),full=num("full")||2,panels=Math.max(1,num("panels"));
      var rod=w+ext*2, fabric=rod*full, per=fabric/panels, length=h+above-0.5;
      result("Hang a rod about <strong>"+fmt(rod,0)+" inches</strong> wide.<br>Buy panels totaling <strong>"+fmt(fabric,0)+" inches</strong> of width — about <strong>"+fmt(per,0)+" inches per panel</strong> across "+panels+" panel"+(panels===1?"":"s")+" — with a drop near <strong>"+fmt(length,1)+" inches</strong> to just kiss the floor. Round up to the nearest stock size.");`,
    how: [
      "Measure the window including trim, then extend the rod 6–10 inches each side so open curtains stack on the wall, not the glass.",
      "Mount the rod 4–6 inches above the frame, or halfway to the ceiling, to make the window look taller.",
      "Fullness is fabric width divided by rod width. Two times is the standard gathered look; 1.5× reads flat and modern.",
      "Length to a half inch above the floor is the clean default. Puddling fabric on the floor is a deliberate style, not an accident to aim for.",
    ],
    faq: [
      { q: "How wide should curtains be for a 60-inch window?", a: "With an 8-inch rod extension each side, the rod is about 76 inches. At standard 2× fullness you want roughly 152 inches of total panel width — two 76-inch panels, so round up to stock 84-inch widths if that is what is sold." },
      { q: "How long should curtains be?", a: "To a half inch above the floor for a tailored look, measured from where the fabric hangs, not the top of the rod." },
      { q: "One panel or two?", a: "Two panels that meet in the middle suit most windows. One wide panel works when it can stack to one side without covering glass." },
    ],
    related: [
      { href: "/cleaning/clean-high-windows-without-ladder/", label: "How to clean high indoor windows without a ladder" },
      { href: "/tools/paint-calculator/", label: "Paint calculator" },
    ],
  },
  {
    slug: "gravel-calculator",
    banners: [{ product: "jetstrike", variant: "intro" }, { product: "seesprox", variant: "end" }],
    name: "Gravel Calculator",
    short: "Cubic yards, tons, and bags",
    summary: "Gravel volume and weight for a path, patio base, or driveway strip, in cubic yards, tons, and bags.",
    description:
      "Free gravel calculator: enter length, width, and depth to get cubic yards, tons, and bags of gravel for a path or base.",
    dek: "Gravel is sold by the ton and spread by volume. This converts your path measurements into both, so the delivery matches the job.",
    image: "/assets/images/tool-gravel-calculator",
    alt: "Gravel garden path with edging, a rake, and a wheelbarrow of pea gravel",
    inputs: `
      <label>Length (ft)<input type="number" id="length" value="20" min="1" step="0.5" inputmode="decimal"></label>
      <label>Width (ft)<input type="number" id="width" value="3" min="0.5" step="0.5" inputmode="decimal"></label>
      <label>Depth (inches)<input type="number" id="depth" value="3" min="0.5" step="0.5" inputmode="decimal"></label>
      <label>Gravel density (tons per cubic yard)<input type="number" id="density" value="1.4" min="0.5" step="0.1" inputmode="decimal"></label>`,
    script: `
      var cuft=num("length")*num("width")*num("depth")/12,cuyd=cuft/27,tons=cuyd*(num("density")||1.4);
      var bags=Math.ceil(cuft/0.5);
      result("You need <strong>"+fmt(cuyd,2)+" cubic yards</strong> of gravel — about <strong>"+fmt(tons,2)+" tons</strong>.<br>In bags that is roughly <strong>"+bags+" half-cubic-foot bags</strong>, which is why anything past a yard usually comes by truck.");`,
    how: [
      "Measure length and width in feet and the finished depth in inches. A garden path wants about 3 inches over compacted base.",
      "Most gravel runs about 1.3–1.5 tons per cubic yard depending on stone and moisture; your supplier's figure wins.",
      "Edging is not decoration — without it, gravel migrates into the lawn one wheelbarrow at a time.",
      "Order a little extra. Gravel settles and compacts, and a second delivery fee dwarfs the cost of a spare quarter yard.",
    ],
    faq: [
      { q: "How much gravel for a 20×3 ft path?", a: "At 3 inches deep, about 0.56 cubic yards, or roughly 0.78 tons. That is around 30 half-cubic-foot bags, so a bulk delivery or a pickup load makes more sense." },
      { q: "How deep should a gravel path be?", a: "About 3 inches of gravel over a compacted base, with landscape fabric or edging to keep it in place." },
      { q: "How many tons in a cubic yard of gravel?", a: "Typically 1.3 to 1.5 tons depending on the stone. This calculator defaults to 1.4 — adjust it to your supplier's number." },
    ],
    related: [
      { href: "/tools/paver-calculator/", label: "Paver calculator" },
      { href: "/tools/mulch-calculator/", label: "Mulch calculator" },
    ],
  },
  {
    slug: "rain-barrel-savings-calculator",
    banners: [{ product: "jetstrike", variant: "intro" }, { product: "seesprox", variant: "end" }],
    name: "Rain Barrel Savings Calculator",
    short: "Gallons your roof can catch",
    summary: "Gallons of rainwater a roof section can collect per inch of rain, and what that water is worth.",
    description:
      "Free rain barrel calculator: enter roof area, monthly rainfall, and water price to estimate gallons collected and money saved with a rain barrel.",
    dek: "One inch of rain on a modest roof section is hundreds of gallons. The barrel is small; the roof is the collector.",
    image: "/assets/images/tool-rain-barrel-savings-calculator",
    alt: "Rain barrel under a house downspout beside raised garden beds",
    inputs: `
      <label>Roof area draining to the barrel (sq ft)<input type="number" id="roof" value="1000" min="50" step="50" inputmode="numeric"></label>
      <label>Rainfall per month (inches)<input type="number" id="rain" value="3" min="0" step="0.5" inputmode="decimal"></label>
      <label>Barrel size (gallons)<input type="number" id="barrel" value="55" min="10" step="5" inputmode="numeric"></label>
      <label>Water price ($ per 1,000 gallons)<input type="number" id="price" value="8" min="0" step="0.5" inputmode="decimal"></label>`,
    script: `
      var roof=num("roof"),rain=num("rain"),barrel=num("barrel")||55,price=num("price");
      var perInch=roof*0.623*0.9, month=perInch*rain, fills=month/barrel, save=month/1000*price;
      result("Each inch of rain sends about <strong>"+fmt(perInch,0)+" gallons</strong> off that roof section.<br>At "+rain+" inches a month, that is <strong>"+fmt(month,0)+" gallons</strong> — about "+fmt(fills,1)+" barrel fills — worth roughly <strong>$"+fmt(save,2)+" a month</strong> if you actually use it all. Storage and garden demand, not rainfall, are usually the limit.");`,
    how: [
      "Roof area is the horizontal footprint draining to that downspout, not the sloped surface. A quarter of a 2,000 sq ft roof is about 500 sq ft.",
      "One inch of rain on one square foot is about 0.623 gallons; the calculator assumes 90% actually reaches the barrel after splashing and gutter losses.",
      "A 55-gallon barrel fills fast in a storm. The savings only count for water you use before the next rain overflows it.",
      "Use a screened lid to keep mosquitoes out, an overflow hose away from the foundation, and never drink barrel water.",
    ],
    faq: [
      { q: "How much water does a 1,000 sq ft roof collect?", a: "About 560 gallons per inch of rain after losses. Even a half-inch shower sends roughly 280 gallons toward the downspout — several barrels' worth." },
      { q: "How much money does a rain barrel save?", a: "Only what you use. At $8 per 1,000 gallons, using 500 gallons a month of barrel water saves about $4. The bigger win is free water for the garden during dry spells." },
      { q: "Is rain barrel water safe for vegetables?", a: "For watering soil around plants, generally yes. Keep it off leaves you eat raw, wash produce, and never use it as drinking water." },
    ],
    related: [
      { href: "/tools/garden-hose-water-usage-calculator/", label: "Garden hose water usage calculator" },
      { href: "/tools/soil-compost-calculator/", label: "Soil and compost calculator" },
    ],
  },
  {
    slug: "ceiling-fan-size-calculator",
    banners: [{ product: "aircooler", variant: "intro" }, { product: "heatoor", variant: "end" }],
    name: "Ceiling Fan Size Calculator",
    short: "Blade span for your room",
    summary: "Recommended ceiling fan blade span and mounting from room size and ceiling height.",
    description:
      "Free ceiling fan size calculator: enter room length, width, and ceiling height to get the recommended blade span in inches.",
    dek: "A fan that is too small stirs the air above your head and nothing else. Blade span follows room size, not taste.",
    image: "/assets/images/tool-ceiling-fan-size-calculator",
    alt: "Modern ceiling fan in a bright living room with a sofa below",
    inputs: `
      <label>Room length (ft)<input type="number" id="length" value="14" min="4" step="0.5" inputmode="decimal"></label>
      <label>Room width (ft)<input type="number" id="width" value="12" min="4" step="0.5" inputmode="decimal"></label>
      <label>Ceiling height (ft)<input type="number" id="height" value="9" min="7" step="0.5" inputmode="decimal"></label>`,
    script: `
      var area=num("length")*num("width"),h=num("height");
      var span = area<=75?36 : area<=144?44 : area<=225?52 : area<=400?60 : 72;
      var mount = h<8.5 ? "With a low ceiling, choose a flush-mount (hugger) fan so blades stay at least 7 ft above the floor."
        : h<=10 ? "A standard downrod that puts blades 8–9 ft above the floor is right for this ceiling."
        : "Use a longer downrod so the blades sit 8–9 ft above the floor, not up in the peak.";
      result("For "+fmt(area,0)+" sq ft, choose about a <strong>"+span+"-inch blade span</strong>"+(area>400?" — or two smaller fans for even coverage":"")+".<br>"+mount+" Keep blades at least 18 inches from walls and sloped ceilings.");`,
    how: [
      "Measure the room length and width; area decides the span, not the room's longest wall.",
      "Rough guide: up to 75 sq ft takes 36 inches, up to 144 takes 44, up to 225 takes 52, and up to 400 takes 60 or more.",
      "Blades should sit 8–9 ft above the floor and never below 7 ft. Ceiling height decides the downrod, not the span.",
      "In winter, reverse the fan at low speed to push warm air down without a draft.",
    ],
    faq: [
      { q: "What size ceiling fan for a 14×12 ft room?", a: "That is 168 sq ft, so a 52-inch blade span is the standard recommendation." },
      { q: "Can a ceiling fan be too big?", a: "Yes — oversized blades too close to walls wobble the airflow and can feel drafty. Keep at least 18 inches between blade tips and walls." },
      { q: "Does a ceiling fan cool the room?", a: "It cools people, not air, by moving air over skin. Turn it off when you leave; it saves nothing in an empty room." },
    ],
    related: [
      { href: "/tools/btu-calculator/", label: "BTU calculator" },
      { href: "/tools/electricity-cost-calculator/", label: "Electricity cost calculator" },
    ],
  },
  {
    slug: "air-purifier-size-calculator",
    banners: [{ product: "drydon", variant: "intro" }, { product: "aircooler", variant: "end" }],
    name: "Air Purifier Size Calculator",
    short: "CADR your room actually needs",
    summary: "Clean Air Delivery Rate (CADR) in cfm from room size, ceiling height, and air changes per hour.",
    description:
      "Free air purifier size calculator: enter room size and ceiling height to estimate the CADR rating an air purifier needs for your room.",
    dek: "Air purifiers are sold by room size claims that assume perfect conditions. CADR is the honest number — here is yours.",
    image: "/assets/images/tool-air-purifier-size-calculator",
    alt: "White air purifier beside a sofa and houseplant in a clean living room",
    inputs: `
      <label>Room size (sq ft)<input type="number" id="sqft" value="200" min="20" step="10" inputmode="numeric"></label>
      <label>Ceiling height (ft)<input type="number" id="height" value="8" min="6" step="0.5" inputmode="decimal"></label>
      <label>Air changes per hour<select id="ach"><option value="3">3 — light use</option><option value="5" selected>5 — standard recommendation</option><option value="8">8 — allergies / heavy particles</option></select></label>`,
    script: `
      var sq=num("sqft"),h=num("height")||8,ach=num("ach")||5;
      var cadr=sq*h*ach/60;
      result("Look for a CADR of at least <strong>"+fmt(cadr,0)+" cfm</strong> for "+fmt(sq,0)+" sq ft at "+ach+" air changes per hour.<br>That matches the two-thirds rule: CADR near two-thirds of the room's square footage. Check the rating at the fan speed you will actually tolerate, not just turbo.");`,
    how: [
      "Measure the room area and ceiling height. Open doorways mean the purifier is really cleaning the connected space too.",
      "Five air changes per hour is a common target for noticeable particle reduction; allergy households often aim higher.",
      "CADR is measured in cubic feet per minute. The AHAM two-thirds rule — CADR about two-thirds of square footage — assumes 8 ft ceilings.",
      "A purifier only cleans at the speed you run it. A quiet unit you leave on beats a loud one you switch off.",
    ],
    faq: [
      { q: "What CADR do I need for a 200 sq ft room?", a: "About 133 cfm at five air changes per hour with 8 ft ceilings — the same answer the two-thirds rule gives." },
      { q: "Do air purifiers help with dust?", a: "A correctly sized HEPA purifier reduces airborne particles, including much of what becomes settled dust. It does not replace cleaning surfaces where dust already landed." },
      { q: "Where should the purifier sit?", a: "Near the source of particles or where you spend time, with clear space around the intake — not tucked behind furniture." },
    ],
    related: [
      { href: "/tools/dehumidifier-size-calculator/", label: "Dehumidifier size calculator" },
      { href: "/outdoor/best-mini-dehumidifier/", label: "Best mini dehumidifier: how to size one" },
    ],
  },
  {
    slug: "rug-size-calculator",
    banners: [{ product: "ionclear", variant: "intro" }, { product: "rowelle", variant: "end" }],
    name: "Rug Size Calculator",
    short: "Rug dimensions that fit the room",
    summary: "Maximum rug size and the nearest standard size from room dimensions and floor margin.",
    description:
      "Free rug size calculator: enter room length and width and the floor margin you want to get rug dimensions and the nearest standard rug size.",
    dek: "A rug that floats in the middle of the room makes the furniture look lost. Size it to the seating, with a border of floor around it.",
    image: "/assets/images/tool-rug-size-calculator",
    alt: "Large area rug under a sofa and coffee table with a tape measure on the floor",
    inputs: `
      <label>Room length (ft)<input type="number" id="length" value="16" min="4" step="0.5" inputmode="decimal"></label>
      <label>Room width (ft)<input type="number" id="width" value="12" min="4" step="0.5" inputmode="decimal"></label>
      <label>Floor margin each side (ft)<input type="number" id="margin" value="2" min="0" step="0.5" inputmode="decimal"></label>`,
    script: `
      var l=num("length"),w=num("width"),m=num("margin");
      var rl=Math.max(0,l-2*m),rw=Math.max(0,w-2*m);
      var sizes=[[3,5],[4,6],[5,8],[6,9],[8,10],[8,12],[9,12],[10,14],[12,15]];
      var best=null;
      for(var i=0;i<sizes.length;i++){var s=sizes[i];if((s[0]<=rw&&s[1]<=rl)||(s[1]<=rw&&s[0]<=rl))best=s;}
      var rec=best?("The largest standard size that fits is about <strong>"+best[0]+"×"+best[1]+" ft</strong>."):"Even a 3×5 ft rug is tight here — measure the seating area instead of the whole room.";
      result("With a "+m+" ft floor border, your rug can be up to <strong>"+fmt(rw,1)+"×"+fmt(rl,1)+" ft</strong>.<br>"+rec+" Front legs of the sofa and chairs should sit on the rug.");`,
    how: [
      "Measure the room, then decide the floor border: 18–24 inches of visible floor around the rug is the classic proportion.",
      "In a living room, at least the front legs of the sofa and chairs belong on the rug. All legs on is better still.",
      "Under a dining table, add 24 inches on every side so chairs stay on the rug when pulled out.",
      "Tape the outline on the floor before ordering. Five minutes with painter's tape prevents the most common rug mistake.",
    ],
    faq: [
      { q: "What rug size for a 16×12 ft living room?", a: "With a 2 ft border, up to 8×12 ft fits, and a 9×12 would leave a narrower border on the short sides. An 8×10 or 9×12 is the usual choice." },
      { q: "Should all furniture legs be on the rug?", a: "Ideally yes, or at least the front legs. A rug touching no furniture looks like a postage stamp." },
      { q: "What about a rug pad?", a: "Use one. It stops slipping, protects the floor, and makes a thin rug feel twice as expensive." },
    ],
    related: [
      { href: "/tools/flooring-calculator/", label: "Flooring calculator" },
      { href: "/tools/curtain-size-calculator/", label: "Curtain size calculator" },
    ],
  },
  {
    slug: "lighting-lumens-calculator",
    banners: [{ product: "ionclear", variant: "intro" }],
    name: "Lighting Lumens Calculator",
    short: "How much light a room needs",
    summary: "Total lumens and bulb count for a room, from area and the brightness the room's job requires.",
    description:
      "Free lighting calculator: enter room size and room type to estimate total lumens needed and how many bulbs that means.",
    dek: "Watts tell you what a bulb costs to run. Lumens tell you whether you can see. Plan the room in lumens.",
    image: "/assets/images/tool-lighting-lumens-calculator",
    alt: "Warm layered lighting in a cozy living room with ceiling light, floor lamp, and table lamp",
    inputs: `
      <label>Room size (sq ft)<input type="number" id="sqft" value="200" min="20" step="10" inputmode="numeric"></label>
      <label>Room type<select id="fc">
        <option value="20" selected>Living room / bedroom (about 20 lumens per sq ft)</option>
        <option value="35">Kitchen general light (about 35 per sq ft)</option>
        <option value="50">Office / task areas (about 50 per sq ft)</option>
        <option value="70">Bathroom vanity / detailed work (about 70 per sq ft)</option>
      </select></label>
      <label>Lumens per bulb<input type="number" id="bulb" value="800" min="100" step="50" inputmode="numeric"></label>`,
    script: `
      var sq=num("sqft"),fc=num("fc")||20,bulb=num("bulb")||800;
      var total=sq*fc,bulbs=Math.ceil(total/bulb);
      result("Aim for about <strong>"+fmt(total,0)+" lumens</strong> total in this room.<br>That is roughly <strong>"+bulbs+" bulbs</strong> at "+fmt(bulb,0)+" lumens each, spread across ceiling, task, and accent lights rather than one harsh source.");`,
    how: [
      "Multiply room area by the lumens per square foot for its job: relaxed rooms near 20, kitchens and offices 35–50, detailed work higher.",
      "An old 60-watt incandescent bulb is about 800 lumens. LED packaging prints lumens prominently now.",
      "Layer the light: one ceiling source plus lamps or under-cabinet strips beats a single bright fixture.",
      "Dimmers let you install for the brightest need and live at the comfortable level.",
    ],
    faq: [
      { q: "How many lumens for a 200 sq ft living room?", a: "About 4,000 lumens total at 20 lumens per square foot — roughly five 800-lumen bulbs spread around the room." },
      { q: "How many lumens is a 60-watt bulb?", a: "About 800 lumens for a traditional 60-watt incandescent. An LED making the same light uses roughly 8–10 watts." },
      { q: "Warm or cool light?", a: "Around 2700–3000K feels warm and residential. Kitchens, bathrooms, and workspaces often prefer 3500–4000K for clearer task light." },
    ],
    related: [
      { href: "/tools/electricity-cost-calculator/", label: "Electricity cost calculator" },
      { href: "/tools/ceiling-fan-size-calculator/", label: "Ceiling fan size calculator" },
    ],
  },
  {
    slug: "fence-panel-calculator",
    banners: [{ product: "repelnest", variant: "intro" }, { product: "seesprox", variant: "end" }],
    name: "Fence Panel Calculator",
    short: "Panels and posts for a fence run",
    summary: "Fence panels and posts needed from fence length, panel width, and gate openings.",
    description:
      "Free fence calculator: enter fence length, panel width, and gates to estimate how many fence panels and posts you need.",
    dek: "Fence math is simple until the gate, the corner, and the last partial panel show up. Count panels and posts before the lumber run.",
    image: "/assets/images/tool-fence-panel-calculator",
    alt: "New wooden privacy fence panels being installed in a backyard",
    inputs: `
      <label>Total fence length (ft)<input type="number" id="length" value="60" min="4" step="1" inputmode="numeric"></label>
      <label>Panel width (ft)<input type="number" id="panel" value="8" min="4" step="1" inputmode="decimal"></label>
      <label>Gates<input type="number" id="gates" value="1" min="0" step="1" inputmode="numeric"></label>
      <label>Gate width each (ft)<input type="number" id="gatew" value="4" min="2" step="0.5" inputmode="decimal"></label>`,
    script: `
      var len=num("length"),panel=num("panel")||8,gates=num("gates"),gatew=num("gatew");
      var run=Math.max(0,len-gates*gatew);
      var panels=Math.ceil(run/panel);
      var posts=panels+1+gates;
      result("You need about <strong>"+panels+" panels</strong> for "+fmt(run,0)+" ft of fence run after gates.<br>Plan on roughly <strong>"+posts+" posts</strong> including gate posts. Corners, slopes, and a cut final panel change the count — lay it out with string before digging.");`,
    how: [
      "Measure each fence run separately, corner to corner, and subtract gate openings.",
      "Standard pre-built panels are 6 or 8 ft wide. The last panel on a run is often cut to fit.",
      "Posts go at every panel joint plus both sides of each gate. Corner and gate posts carry more load and deserve deeper footings.",
      "Call before you dig, and check property lines and local fence height rules before the first hole.",
    ],
    faq: [
      { q: "How many 8 ft panels for a 60 ft fence with one gate?", a: "Subtract a 4 ft gate and 56 ft remains, which is exactly seven 8 ft panels, plus about nine posts including the gate posts." },
      { q: "How deep should fence posts go?", a: "A common rule is one-third of the post length underground, and below the frost line in cold climates. Local code and soil decide the final number." },
      { q: "Panels or picket-by-picket?", a: "Panels are faster on flat ground. Building in place handles slopes and odd lengths more gracefully." },
    ],
    related: [
      { href: "/tools/concrete-bag-calculator/", label: "Concrete bag calculator" },
      { href: "/outdoor/how-to-keep-mice-out-of-shed/", label: "How to keep mice out of a shed" },
    ],
  },
  {
    slug: "deck-board-calculator",
    banners: [{ product: "jetstrike", variant: "intro" }, { product: "seesprox", variant: "end" }],
    name: "Deck Board Calculator",
    short: "Boards for a deck surface",
    summary: "Deck boards to buy from deck size, board width and length, and a waste allowance.",
    description:
      "Free deck board calculator: enter deck dimensions and board size to estimate how many deck boards you need, including waste.",
    dek: "Deck boards are the visible half of the budget. Count them with waste included, and the lumber order stops being a guess.",
    image: "/assets/images/tool-deck-board-calculator",
    alt: "Wooden deck boards being installed on a backyard deck frame with a drill and tape measure",
    inputs: `
      <label>Deck length (ft)<input type="number" id="length" value="16" min="4" step="0.5" inputmode="decimal"></label>
      <label>Deck width (ft)<input type="number" id="width" value="12" min="4" step="0.5" inputmode="decimal"></label>
      <label>Board face width (inches)<input type="number" id="bw" value="5.5" min="2" step="0.5" inputmode="decimal"></label>
      <label>Board length (ft)<input type="number" id="bl" value="12" min="4" step="1" inputmode="numeric"></label>
      <label>Waste allowance (%)<input type="number" id="waste" value="10" min="0" step="1" inputmode="numeric"></label>`,
    script: `
      var area=num("length")*num("width"),bw=num("bw")||5.5,bl=num("bl")||12,waste=num("waste");
      var coverage=bw/12*bl;
      var boards=Math.ceil(area*(1+waste/100)/coverage);
      result("The deck is <strong>"+fmt(area,0)+" sq ft</strong>. Each board covers about "+fmt(coverage,1)+" sq ft.<br>Buy about <strong>"+boards+" boards</strong> including "+waste+"% waste for cuts and the boards you reject at the lumber pile. Framing, railing, and stairs are separate counts.");`,
    how: [
      "Measure the finished deck surface length and width. This calculator counts surface boards only, not framing or railing.",
      "A nominal 2×6 deck board shows about 5.5 inches of face. Composite boards are often 5.5 inches too — check the label.",
      "Ten percent waste covers cuts, defects, and the board with the knot exactly where a screw needs to go.",
      "Pick through the pile. Straight boards now are cheaper than replacing a crowned one later.",
    ],
    faq: [
      { q: "How many deck boards for a 16×12 ft deck?", a: "That is 192 sq ft. With 5.5-inch by 12 ft boards covering about 5.5 sq ft each and 10% waste, buy about 39 boards." },
      { q: "Does this include framing lumber?", a: "No. Joists, beams, posts, and railing depend on span tables and local code. This counts the walking surface only." },
      { q: "Wood or composite?", a: "Pressure-treated wood costs less up front and wants periodic sealing. Composite costs more and mostly wants washing. The board count math is the same." },
    ],
    related: [
      { href: "/tools/fence-panel-calculator/", label: "Fence panel calculator" },
      { href: "/cleaning/how-to-clean-pollen-off-outdoor-furniture/", label: "How to clean pollen off outdoor furniture" },
    ],
  },
  {
    slug: "paver-calculator",
    banners: [{ product: "jetstrike", variant: "intro" }, { product: "seesprox", variant: "end" }],
    name: "Paver Calculator",
    short: "Pavers and sand for a patio",
    summary: "Paver count and bedding sand for a patio or walkway, from area, paver size, and waste.",
    description:
      "Free paver calculator: enter patio size and paver dimensions to estimate how many pavers and how much bedding sand you need.",
    dek: "Pavers are heavy, and a second trip for one more pallet is a special kind of tired. Count pavers and sand together.",
    image: "/assets/images/tool-paver-calculator",
    alt: "Concrete pavers being laid on sand for a garden patio with a level and mallet",
    inputs: `
      <label>Patio length (ft)<input type="number" id="length" value="12" min="1" step="0.5" inputmode="decimal"></label>
      <label>Patio width (ft)<input type="number" id="width" value="10" min="1" step="0.5" inputmode="decimal"></label>
      <label>Paver length (inches)<input type="number" id="pl" value="12" min="2" step="1" inputmode="decimal"></label>
      <label>Paver width (inches)<input type="number" id="pw" value="12" min="2" step="1" inputmode="decimal"></label>
      <label>Waste allowance (%)<input type="number" id="waste" value="10" min="0" step="1" inputmode="numeric"></label>`,
    script: `
      var area=num("length")*num("width"),pl=num("pl")||12,pw=num("pw")||12,waste=num("waste");
      var pavers=Math.ceil(area*144/(pl*pw)*(1+waste/100));
      var sand=area/12;
      result("For "+fmt(area,0)+" sq ft, buy about <strong>"+pavers+" pavers</strong> including "+waste+"% waste for cuts.<br>Bedding sand at 1 inch deep is about <strong>"+fmt(sand,1)+" cubic feet</strong> ("+fmt(sand/27,2)+" cubic yards), plus compacted gravel base underneath.");`,
    how: [
      "Measure the patio length and width. Curves and borders add cuts, which is what the waste allowance is for.",
      "Ten percent waste suits a rectangular layout. Herringbone and diagonal patterns want 15% or more.",
      "Pavers sit on about 1 inch of bedding sand over compacted gravel base — the base does the structural work.",
      "Edge restraints keep the field from spreading. Without them, the border pavers wander first.",
    ],
    faq: [
      { q: "How many 12×12 pavers for a 12×10 ft patio?", a: "That is 120 sq ft, so 120 pavers exactly and about 132 with 10% waste for cuts and breakage." },
      { q: "How much sand under pavers?", a: "About 1 inch of bedding sand over the compacted base. A 120 sq ft patio needs roughly 10 cubic feet of sand." },
      { q: "Do pavers need a gravel base?", a: "Yes. Four to six inches of compacted gravel is what stops the patio from sinking and heaving with the seasons." },
    ],
    related: [
      { href: "/cleaning/how-to-clean-patio-pavers-with-a-garden-hose/", label: "How to clean patio pavers with a garden hose" },
      { href: "/tools/gravel-calculator/", label: "Gravel calculator" },
    ],
  },
  {
    slug: "attic-insulation-calculator",
    banners: [{ product: "repelnest", variant: "intro" }, { product: "pestpulse", variant: "end" }],
    name: "Attic Insulation Calculator",
    short: "Bags to reach your target R-value",
    summary: "Blown-in insulation bags and target depth from attic area, current R-value, and goal R-value.",
    description:
      "Free attic insulation calculator: enter attic area, current and target R-values, and bag coverage to estimate bags of blown-in insulation.",
    dek: "Attic insulation is one of the few upgrades that pays you back every month. The math is area, R-value, and the coverage chart on the bag.",
    image: "/assets/images/tool-attic-insulation-calculator",
    alt: "Attic with blown-in insulation between the joists and a measuring ruler",
    inputs: `
      <label>Attic area (sq ft)<input type="number" id="area" value="1000" min="50" step="50" inputmode="numeric"></label>
      <label>Current R-value<input type="number" id="current" value="13" min="0" step="1" inputmode="numeric"></label>
      <label>Target R-value<input type="number" id="target" value="49" min="10" step="1" inputmode="numeric"></label>
      <label>Bag coverage at added depth (sq ft per bag, from the chart)<input type="number" id="coverage" value="40" min="5" step="1" inputmode="numeric"></label>`,
    script: `
      var area=num("area"),cur=num("current"),target=num("target"),cov=num("coverage")||40;
      var added=Math.max(0,target-cur);
      var bags=Math.ceil(area/cov);
      var depth=target/3.6;
      result("You are adding about <strong>R-"+added+"</strong> over "+fmt(area,0)+" sq ft.<br>At "+cov+" sq ft per bag from the coverage chart, buy about <strong>"+bags+" bags</strong>. Finished cellulose depth for R-"+target+" is roughly "+fmt(depth,1)+" inches — mark rulers in the attic and blow to the line. Air-seal leaks first; insulation over open gaps underperforms.");`,
    how: [
      "Attic area is roughly the footprint of the house. Measure length times width of the attic floor.",
      "Estimate current R-value from existing depth: cellulose is about R-3.6 per inch, fiberglass batts are labeled.",
      "Bag coverage comes from the chart on the bag for the R-value you are adding — it changes with depth, so use the right row.",
      "Seal air leaks around lights, pipes, and the hatch before adding insulation. Moving air bypasses insulation entirely.",
    ],
    faq: [
      { q: "How many bags for a 1,000 sq ft attic?", a: "At 40 sq ft per bag from the coverage chart, about 25 bags. The chart row for your added R-value decides the real number." },
      { q: "What R-value should an attic have?", a: "Many cold and mixed climates target R-49 or higher in the attic. Check current local guidance for your climate zone." },
      { q: "Can I blow insulation myself?", a: "Yes — rental blowers are commonly free with a minimum bag purchase, and it is a two-person job: one feeding the hopper, one in the attic with the hose." },
    ],
    related: [
      { href: "/outdoor/how-to-keep-mice-out-of-attic/", label: "How to keep mice out of the attic" },
      { href: "/tools/btu-calculator/", label: "BTU calculator" },
    ],
  },
  {
    slug: "pool-volume-calculator",
    banners: [{ product: "jetstrike", variant: "intro" }, { product: "seesprox", variant: "end" }],
    name: "Pool Volume Calculator",
    short: "Gallons in your pool",
    summary: "Pool gallons from length, width, average depth, and shape, plus pump turnover time.",
    description:
      "Free pool volume calculator: enter pool length, width, average depth, and shape to estimate gallons and pump turnover hours.",
    dek: "Every chemical dose, filter size, and heater rating starts with gallons. Guessing the volume is how pool water goes sideways.",
    image: "/assets/images/tool-pool-volume-calculator",
    alt: "Rectangular backyard swimming pool with clear blue water and a patio",
    inputs: `
      <label>Pool length (ft)<input type="number" id="length" value="30" min="4" step="1" inputmode="decimal"></label>
      <label>Pool width (ft)<input type="number" id="width" value="15" min="4" step="1" inputmode="decimal"></label>
      <label>Average depth (ft)<input type="number" id="depth" value="5" min="1" step="0.5" inputmode="decimal"></label>
      <label>Shape<select id="shape"><option value="1" selected>Rectangular</option><option value="0.785">Oval / round</option><option value="0.85">Kidney / freeform (approx.)</option></select></label>
      <label>Pump flow (gallons per minute)<input type="number" id="gpm" value="50" min="5" step="5" inputmode="numeric"></label>`,
    script: `
      var gallons=num("length")*num("width")*num("depth")*7.48*(num("shape")||1);
      var hours=gallons/((num("gpm")||50)*60);
      result("Your pool holds about <strong>"+fmt(gallons,0)+" gallons</strong>.<br>At "+num("gpm")+" gallons per minute, one full turnover takes about <strong>"+fmt(hours,1)+" hours</strong> of pump run time. Dose chemicals from the product label for this volume, never from memory.");`,
    how: [
      "Average depth is the shallow end plus the deep end, divided by two. Measure water depth, not wall height.",
      "Rectangular pools are length × width × average depth × 7.48. Ovals and rounds use about 0.785 of that box.",
      "One turnover — filtering the full volume once — is the usual daily minimum in swim season.",
      "Write the gallon figure inside the equipment pad door. Future you, holding a chemical bottle, will be grateful.",
    ],
    faq: [
      { q: "How many gallons in a 30×15 ft pool?", a: "At 5 ft average depth, about 16,800 gallons for a rectangular pool." },
      { q: "How long should the pump run?", a: "Long enough for at least one turnover a day in season. At 50 gallons per minute, a 16,800-gallon pool needs about 5.6 hours." },
      { q: "Why does volume matter for chemicals?", a: "Every dose on the label is per gallon. Underestimating volume under-doses; overestimating can push chemistry too far the other way." },
    ],
    related: [
      { href: "/tools/rain-barrel-savings-calculator/", label: "Rain barrel savings calculator" },
      { href: "/tools/garden-hose-water-usage-calculator/", label: "Garden hose water usage calculator" },
    ],
  },
  {
    slug: "generator-wattage-calculator",
    banners: [{ product: "heatoor", variant: "intro" }, { product: "aircooler", variant: "end" }],
    name: "Generator Wattage Calculator",
    short: "Generator size for backup power",
    summary: "Running watts, motor surge, and recommended generator size from the appliances you need to keep on.",
    description:
      "Free generator wattage calculator: add up essential appliance watts and motor surge to estimate the portable generator size you need.",
    dek: "A generator that cannot start the furnace blower or the sump pump is an expensive noise machine. Add surge before you shop.",
    image: "/assets/images/tool-generator-wattage-calculator",
    alt: "Portable generator on a driveway beside a house with an extension cord",
    inputs: `
      <label>Refrigerator (watts)<input type="number" id="fridge" value="800" min="0" step="50" inputmode="numeric"></label>
      <label>Lights and electronics (watts)<input type="number" id="lights" value="300" min="0" step="50" inputmode="numeric"></label>
      <label>Furnace blower or AC (watts)<input type="number" id="hvac" value="1000" min="0" step="50" inputmode="numeric"></label>
      <label>Sump or well pump (watts)<input type="number" id="pump" value="800" min="0" step="50" inputmode="numeric"></label>
      <label>Other essentials (watts)<input type="number" id="other" value="500" min="0" step="50" inputmode="numeric"></label>
      <label>Largest motor surge extra (watts)<input type="number" id="surge" value="1000" min="0" step="100" inputmode="numeric"></label>`,
    script: `
      var running=num("fridge")+num("lights")+num("hvac")+num("pump")+num("other");
      var peak=running+num("surge");
      var size=Math.ceil(peak*1.25/500)*500;
      result("Your essentials draw about <strong>"+fmt(running,0)+" running watts</strong>, peaking near "+fmt(peak,0)+" watts when the largest motor starts.<br>Shop for a generator rated around <strong>"+fmt(size,0)+" watts</strong> so it is not running flat-out. Never run a generator indoors or in a garage — carbon monoxide kills quietly.");`,
    how: [
      "List only what must run: fridge, heat or AC blower, sump or well pump, lights, and medical devices first.",
      "Motors draw two to three times their running watts for a moment at startup. Add the largest motor's surge, not every motor's.",
      "Size with headroom. A generator loafing at 60–80% load is quieter, thriftier, and lasts longer than one at full throttle.",
      "Run it outdoors, well away from windows, and let it cool before refueling. A transfer switch or interlock is the safe way to power house circuits.",
    ],
    faq: [
      { q: "What size generator for a fridge, furnace, and lights?", a: "Roughly 2,100 running watts for those three, but motor surge pushes the sensible purchase toward a 4,000–5,500 watt unit." },
      { q: "What is surge wattage?", a: "The brief extra power a motor needs to start. Generator labels list both running and surge (starting) watts — your peak must fit under the surge rating." },
      { q: "Can I plug a generator into a wall outlet?", a: "No — backfeeding is dangerous and illegal in most places. Use extension cords to appliances or a proper transfer switch installed by an electrician." },
    ],
    related: [
      { href: "/tools/electricity-cost-calculator/", label: "Electricity cost calculator" },
      { href: "/outdoor/are-plug-in-space-heaters-safe/", label: "Are plug-in space heaters safe?" },
    ],
  },
];
