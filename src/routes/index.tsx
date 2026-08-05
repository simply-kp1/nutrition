import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { readFile, writeFile } from "node:fs/promises";
import { useEffect, useRef, useState } from "react";
import type { DragEvent, FormEvent } from "react";

/* ================================================================== */
/* Server function: waitlist email capture (append-only, deduplicated) */
/* ================================================================== */

const saveEmail = createServerFn({ method: "POST" })
  .validator((d: unknown) => {
    const email =
      typeof d === "object" && d !== null && "email" in d
        ? String((d as { email: unknown }).email ?? "").trim().toLowerCase()
        : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw new Error("That doesn't look like a valid email address.");
    }
    return { email };
  })
  .handler(async ({ data }) => {
    const file = "waitlist.json"; // resolves to the site root (server CWD)
    let list: { email: string; joinedAt: string }[] = [];
    try {
      const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
      if (Array.isArray(parsed)) {
        list = parsed.filter(
          (e): e is { email: string; joinedAt: string } =>
            !!e &&
            typeof e === "object" &&
            typeof (e as { email?: unknown }).email === "string",
        );
      }
    } catch {
      // File doesn't exist yet (or is unreadable) — start a fresh list.
    }
    if (list.some((e) => e.email === data.email)) {
      return { ok: true, duplicate: true };
    }
    list.push({ email: data.email, joinedAt: new Date().toISOString() });
    await writeFile(file, JSON.stringify(list, null, 2) + "\n", "utf8");
    return { ok: true, duplicate: false };
  });

/* ================================================================== */
/* Meal analysis                                                       */
/* ================================================================== */

type Meal = {
  name: string;
  emoji: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  vita: number;
  vitc: number;
  iron: number;
  calcium: number;
  confidence: number;
  highlights: string[];
};

const fallbackMeal = (message: string): Meal => ({
  name: `Analysis unavailable: ${message}`,
  emoji: "⚠️",
  calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0,
  vita: 0, vitc: 0, iron: 0, calcium: 0, confidence: 0,
  highlights: [],
});

const analyzeMeal = createServerFn({ method: "POST" })
  .validator((d: unknown) => {
    const image = typeof d === "object" && d !== null && "image" in d
      ? String((d as { image: unknown }).image ?? "") : "";
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) {
      throw new Error("Please provide a valid image.");
    }
    if (image.length > 8_000_000) throw new Error("Image is too large.");
    return { image };
  })
  .handler(async ({ data }): Promise<Meal> => {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) return fallbackMeal("the AI service is not configured");
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: "gpt-4o",
          max_tokens: 500,
          response_format: { type: "json_object" },
          messages: [{ role: "user", content: [
            { type: "text", text: "Analyze this food photo. Identify the meal and estimate the nutrition for the visible serving. Return ONLY JSON with exactly these fields: name (string), emoji (string), calories (number), protein (g number), carbs (g number), fat (g number), fiber (g number), sodium (mg number), vita (%DV number), vitc (%DV number), iron (%DV number), calcium (%DV number), confidence (0-100 number), highlights (string array of 1-2 key nutritional callouts). Be honest about uncertainty." },
            { type: "image_url", image_url: { url: data.image } },
          ] }],
        }),
      });
      if (!response.ok) throw new Error(`AI service returned ${response.status}`);
      const body = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
      const parsed = JSON.parse(body.choices?.[0]?.message?.content ?? "") as Partial<Meal>;
      const numeric = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : 0;
      return {
        name: typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim() : "Unknown meal",
        emoji: typeof parsed.emoji === "string" ? parsed.emoji : "🍽️",
        calories: numeric(parsed.calories), protein: numeric(parsed.protein), carbs: numeric(parsed.carbs),
        fat: numeric(parsed.fat), fiber: numeric(parsed.fiber), sodium: numeric(parsed.sodium),
        vita: numeric(parsed.vita), vitc: numeric(parsed.vitc), iron: numeric(parsed.iron), calcium: numeric(parsed.calcium),
        confidence: Math.max(0, Math.min(100, numeric(parsed.confidence))),
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights.filter((h): h is string => typeof h === "string").slice(0, 2) : [],
      };
    } catch (error) {
      console.error("Meal analysis failed", error);
      return fallbackMeal("we couldn't analyze this photo");
    }
  });

// Previous simulated MEALS/pickMeal implementation intentionally removed.

const macroPct = (grams: number, max: number) =>
  Math.min(100, Math.round((grams / max) * 100));

/* ================================================================== */
/* Route                                                               */
/* ================================================================== */

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return (
    <main className="bg-white">
      <Nav />
      <Hero />
      <HowItWorks />
      <DemoSection />
      <Pricing />
      <WaitlistSection />
      <Footer />
    </main>
  );
}

/* ================================================================== */
/* Nav                                                                 */
/* ================================================================== */

function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-gray-100 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <a href="#" className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-green-600 text-lg shadow-sm">
            🥗
          </span>
          <span className="text-lg font-bold tracking-tight text-gray-900">
            NutriScan<span className="text-green-600"> AI</span>
          </span>
        </a>
        <nav className="hidden items-center gap-8 text-sm font-medium text-gray-600 md:flex">
          <a href="#how" className="transition-colors hover:text-green-700">
            How it works
          </a>
          <a href="#demo" className="transition-colors hover:text-green-700">
            Live demo
          </a>
          <a href="#pricing" className="transition-colors hover:text-green-700">
            Pricing
          </a>
        </nav>
        <a
          href="#waitlist"
          className="rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-green-700"
        >
          Get early access
        </a>
      </div>
    </header>
  );
}

/* ================================================================== */
/* Hero                                                                */
/* ================================================================== */

function Hero() {
  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-green-50/80 via-white to-white">
      <div className="mx-auto grid max-w-6xl gap-12 px-4 pb-16 pt-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:pb-24 lg:pt-24">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-green-200 bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
            <span className="h-1.5 w-1.5 rounded-full bg-green-600" />
            AI-powered food analysis
          </span>
          <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight text-gray-900 sm:text-5xl lg:text-6xl">
            Know What's On Your Plate —{" "}
            <span className="text-green-600">Instantly</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-gray-600">
            Snap a photo of any meal and get a complete nutritional breakdown in
            seconds. No manual logging, no guesswork.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <a
              href="#demo"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-green-600 px-7 py-3.5 text-base font-semibold text-white shadow-lg shadow-green-600/25 transition hover:bg-green-700"
            >
              Try the Demo ↓
            </a>
            <a
              href="#how"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-gray-200 bg-white px-7 py-3.5 text-base font-semibold text-gray-700 transition hover:border-green-300 hover:text-green-700"
            >
              See how it works
            </a>
          </div>
          <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-sm font-medium text-gray-600">
            <li className="flex items-center gap-2">
              <span aria-hidden="true">📸</span> Snap a photo
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true">⚡</span> Results in ~2 seconds
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true">📊</span> Macros & micronutrients
            </li>
          </ul>
        </div>
        <HeroMock />
      </div>
    </section>
  );
}

function HeroMock() {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div
        aria-hidden="true"
        className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-green-200/60 via-green-50 to-amber-100/60 blur-2xl"
      />
      <div className="relative rounded-3xl border border-gray-100 bg-white p-5 shadow-2xl shadow-green-900/10">
        <div className="flex items-center justify-between">
          <span className="text-3xl" aria-hidden="true">
            🥗
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-xs font-bold text-green-700">
            ✓ AI Confidence: 94%
          </span>
        </div>
        <h3 className="mt-3 text-lg font-bold text-gray-900">
          Grilled Chicken Salad
        </h3>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className="text-4xl font-extrabold text-green-600">485</span>
          <span className="text-sm font-medium text-gray-500">
            kcal · per serving
          </span>
        </div>
        <div className="mt-5 space-y-3">
          <MacroBar
            label="Protein"
            grams={42}
            pct={84}
            colorClass="bg-green-600"
          />
          <MacroBar label="Carbs" grams={28} pct={56} colorClass="bg-amber-500" />
          <MacroBar label="Fat" grams={22} pct={44} colorClass="bg-orange-400" />
        </div>
        <div className="mt-5 grid grid-cols-3 gap-2">
          {[
            ["Fiber", "6 g"],
            ["Sodium", "780 mg"],
            ["Vit C", "40% DV"],
          ].map(([label, value]) => (
            <div
              key={label}
              className="rounded-xl bg-gray-50 px-2 py-2 text-center"
            >
              <p className="text-[11px] font-medium text-gray-500">{label}</p>
              <p className="mt-0.5 text-sm font-bold text-gray-900">{value}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ================================================================== */
/* How it works                                                        */
/* ================================================================== */

const STEPS = [
  {
    emoji: "📸",
    title: "Snap a photo",
    body: "Point your phone at any meal — a restaurant plate, a home-cooked bowl, or a grab-and-go snack.",
  },
  {
    emoji: "🤖",
    title: "AI analyzes it",
    body: "Computer vision identifies ingredients, estimates portion sizes, and breaks down the macros.",
  },
  {
    emoji: "📊",
    title: "Get your breakdown",
    body: "Calories, protein, carbs, fat, and key micronutrients — displayed in seconds.",
  },
];

function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-24">
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-sm font-bold uppercase tracking-widest text-green-600">
          How it works
        </p>
        <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-gray-900 sm:text-4xl">
          From photo to nutrition facts in three steps
        </h2>
        <p className="mt-4 text-lg text-gray-600">
          No typing, no searching databases, no estimating portions by eye.
        </p>
      </div>
      <div className="mt-14 grid gap-6 md:grid-cols-3">
        {STEPS.map((step, i) => (
          <div
            key={step.title}
            className="relative rounded-3xl border border-gray-100 bg-white p-7 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
          >
            <span className="absolute right-6 top-6 text-sm font-bold text-gray-200">
              0{i + 1}
            </span>
            <span
              className="grid h-14 w-14 place-items-center rounded-2xl bg-green-50 text-3xl"
              aria-hidden="true"
            >
              {step.emoji}
            </span>
            <h3 className="mt-5 text-xl font-bold text-gray-900">{step.title}</h3>
            <p className="mt-2 leading-relaxed text-gray-600">{step.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ================================================================== */
/* Live demo                                                           */
/* ================================================================== */

type DemoState =
  | { phase: "idle" }
  | { phase: "scanning"; previewUrl: string }
  | { phase: "done"; previewUrl: string; meal: Meal };

/** Resize in-browser before encoding so uploads stay quick and inexpensive. */
function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("That image could not be decoded."));
      image.onload = () => {
        const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function DemoSection() {
  const [state, setState] = useState<DemoState>({ phase: "idle" });
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  const setPreview = (url: string | null) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = url;
  };

  const acceptFile = async (file: File | undefined | null) => {
    if (!file) return;
    const isImage = file.type.startsWith("image/") && /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!isImage) {
      setError("Please upload a photo in JPG, PNG, or WebP format.");
      setState({ phase: "idle" });
      return;
    }
    setError(null);
    setPreview(URL.createObjectURL(file));
    const previewUrl = previewRef.current!;
    setState({ phase: "scanning", previewUrl });
    try {
      const image = await fileToDataUrl(file);
      const meal = await analyzeMeal({ data: { image } });
      if (meal.name.startsWith("Analysis unavailable:")) {
        setError("Couldn't analyze this photo — try another angle.");
        setState({ phase: "idle" });
        return;
      }
      setState({ phase: "done", previewUrl, meal });
    } catch (analysisError) {
      console.error(analysisError);
      setError("Couldn't analyze this photo — try another angle.");
      setState({ phase: "idle" });
    }
  };

  const reset = () => {
    setPreview(null);
    setError(null);
    setState({ phase: "idle" });
    if (inputRef.current) inputRef.current.value = "";
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    acceptFile(e.dataTransfer.files?.[0]);
  };

  return (
    <section
      id="demo"
      className="bg-gradient-to-b from-white to-green-50/60 py-20 lg:py-24"
    >
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-bold uppercase tracking-widest text-green-600">
            Live demo
          </p>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-gray-900 sm:text-4xl">
            See it in action
          </h2>
          <p className="mt-4 text-lg text-gray-600">
            Upload a food photo and watch the scan. Our AI identifies the meal and
            estimates calories, macros, and key micronutrients in seconds.
          </p>
        </div>

        <div className="mt-10">
          {state.phase === "idle" && (
            <UploadZone
              dragOver={dragOver}
              error={error}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              onBrowse={() => inputRef.current?.click()}
            />
          )}

          {state.phase === "scanning" && (
            <ScanningCard
              key={state.previewUrl}
              previewUrl={state.previewUrl}
            />
          )}

          {state.phase === "done" && (
            <ResultCard
              previewUrl={state.previewUrl}
              meal={state.meal}
              onReset={reset}
            />
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => acceptFile(e.target.files?.[0])}
        />
      </div>
    </section>
  );
}

function UploadZone({
  dragOver,
  error,
  onDragOver,
  onDragLeave,
  onDrop,
  onBrowse,
}: {
  dragOver: boolean;
  error: string | null;
  onDragOver: (e: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: DragEvent<HTMLDivElement>) => void;
  onBrowse: () => void;
}) {
  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={onBrowse}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onBrowse();
          }
        }}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed px-6 py-16 text-center transition ${
          dragOver
            ? "border-green-500 bg-green-50"
            : "border-gray-300 bg-white hover:border-green-400 hover:bg-green-50/50"
        }`}
      >
        <span
          className="grid h-16 w-16 place-items-center rounded-2xl bg-green-50 text-3xl"
          aria-hidden="true"
        >
          📷
        </span>
        <p className="mt-2 text-lg font-semibold text-gray-900">
          Drop your food photo here
        </p>
        <p className="text-gray-500">
          or{" "}
          <span className="font-semibold text-green-600 underline underline-offset-2">
            browse files
          </span>
        </p>
        <p className="mt-2 text-xs text-gray-400">
          JPG, PNG or WebP · works great on your phone
        </p>
      </div>
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          {error}
        </p>
      )}
    </div>
  );
}

function ScanningCard({ previewUrl }: { previewUrl: string }) {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-gray-200 bg-gray-50 shadow-xl shadow-gray-900/5">
      <img
        src={previewUrl}
        alt="Uploaded food photo being analyzed"
        className="h-56 w-full object-cover opacity-90 sm:h-72"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/10" />
      <div
        aria-hidden="true"
        className="scan-line absolute inset-x-4 h-0.5 rounded-full bg-green-400 shadow-[0_0_16px_2px_rgba(22,163,74,0.8)]"
      />
      <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
        <p className="text-sm font-bold text-white">Analyzing your meal…</p>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/25">
          <div className="scan-progress h-full rounded-full bg-green-400" />
        </div>
        <ul className="mt-3 space-y-1 text-xs font-medium text-green-100">
          <li className="step-in" style={{ animationDelay: "0s" }}>
            ✓ Detecting food items
          </li>
          <li className="step-in" style={{ animationDelay: "0.8s" }}>
            ✓ Estimating portion sizes
          </li>
          <li className="step-in" style={{ animationDelay: "1.6s" }}>
            ✓ Calculating macros & micronutrients
          </li>
        </ul>
      </div>
    </div>
  );
}

function ResultCard({
  previewUrl,
  meal,
  onReset,
}: {
  previewUrl: string;
  meal: Meal;
  onReset: () => void;
}) {
  return (
    <div className="animate-fade-up overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-xl shadow-gray-900/5">
      <div className="relative">
        <img
          src={previewUrl}
          alt="Uploaded food photo"
          className="h-44 w-full object-cover sm:h-56"
        />
        <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-green-700 shadow">
          ✓ AI Confidence: {meal.confidence}%
        </span>
      </div>

      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-green-600">
              Detected meal
            </p>
            <h3 className="mt-1.5 text-2xl font-extrabold tracking-tight text-gray-900">
              {meal.emoji} {meal.name}
            </h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {meal.highlights.map((h) => (
                <span
                  key={h}
                  className="rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-700"
                >
                  {h}
                </span>
              ))}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-4xl font-extrabold tracking-tight text-green-600">
              {meal.calories}
            </p>
            <p className="text-xs font-medium text-gray-500">kcal · serving</p>
          </div>
        </div>

        <div className="mt-6 rounded-2xl bg-gray-50 p-4 sm:p-5">
          <p className="mb-4 text-xs font-bold uppercase tracking-widest text-gray-500">
            Macronutrients
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <MacroBar
              label="Protein"
              grams={meal.protein}
              pct={macroPct(meal.protein, 45)}
              colorClass="bg-green-600"
            />
            <MacroBar
              label="Carbs"
              grams={meal.carbs}
              pct={macroPct(meal.carbs, 60)}
              colorClass="bg-amber-500"
            />
            <MacroBar
              label="Fat"
              grams={meal.fat}
              pct={macroPct(meal.fat, 30)}
              colorClass="bg-orange-400"
            />
          </div>
        </div>

        <div className="mt-5">
          <p className="mb-3 text-xs font-bold uppercase tracking-widest text-gray-500">
            Micronutrients
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <MicroChip label="Fiber" value={`${meal.fiber} g`} />
            <MicroChip label="Sodium" value={`${meal.sodium} mg`} />
            <MicroChip label="Vitamin A" value={`${meal.vita}% DV`} />
            <MicroChip label="Vitamin C" value={`${meal.vitc}% DV`} />
            <MicroChip label="Iron" value={`${meal.iron}% DV`} />
            <MicroChip label="Calcium" value={`${meal.calcium}% DV`} />
          </div>
        </div>

        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-gray-300 bg-white px-6 py-3 text-sm font-semibold text-gray-700 transition hover:border-green-400 hover:text-green-700"
          >
            ↻ Try Another Photo
          </button>
        </div>
        <p className="mt-4 text-xs text-gray-400">
          Simulated demo result — the full app will analyze your actual photo in
          real time.
        </p>
      </div>
    </div>
  );
}

function MacroBar({
  label,
  grams,
  pct,
  colorClass,
}: {
  label: string;
  grams: number;
  pct: number;
  colorClass: string;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          {label}
        </span>
        <span className="text-sm font-bold text-gray-900">{grams}g</span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-gray-200/70">
        <div
          className={`h-full rounded-full ${colorClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function MicroChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-xl bg-gray-50 px-3 py-2.5">
      <span className="text-xs font-medium text-gray-500">{label}</span>
      <span className="text-sm font-bold text-gray-900">{value}</span>
    </div>
  );
}

/* ================================================================== */
/* Pricing                                                             */
/* ================================================================== */

function Pricing() {
  return (
    <section id="pricing" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-24">
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-sm font-bold uppercase tracking-widest text-green-600">
          Pricing
        </p>
        <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-gray-900 sm:text-4xl">
          Simple plans for serious tracking
        </h2>
        <p className="mt-4 text-lg text-gray-600">
          One subscription, unlimited scans. Pick a billing cycle that fits.
        </p>
      </div>

      <div className="mx-auto mt-14 grid max-w-4xl gap-6 md:grid-cols-2">
        <div className="flex flex-col rounded-3xl border border-gray-200 bg-white p-8 shadow-sm">
          <h3 className="text-lg font-bold text-gray-900">Monthly</h3>
          <p className="mt-1 text-sm text-gray-500">Billed monthly · cancel anytime</p>
          <div className="mt-6 flex items-baseline gap-1.5">
            <span className="text-5xl font-extrabold tracking-tight text-gray-900">
              $129
            </span>
            <span className="text-sm font-medium text-gray-500">/month</span>
          </div>
          <ul className="mt-8 space-y-3 text-sm text-gray-600">
            {[
              "Unlimited AI photo scans",
              "Full macro & micronutrient breakdown",
              "Portion-size estimation",
              "Meal history & trends",
            ].map((f) => (
              <li key={f} className="flex items-start gap-2.5">
                <span className="mt-0.5 text-green-600" aria-hidden="true">
                  ✓
                </span>
                {f}
              </li>
            ))}
          </ul>
          <a
            href="#waitlist"
            className="mt-9 inline-flex items-center justify-center rounded-full border border-gray-300 bg-white px-6 py-3 text-sm font-semibold text-gray-700 transition hover:border-green-400 hover:text-green-700"
          >
            Join the waitlist
          </a>
        </div>

        <div className="relative flex flex-col rounded-3xl border-2 border-green-600 bg-white p-8 shadow-xl shadow-green-600/10">
          <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-green-600 px-4 py-1 text-xs font-bold uppercase tracking-wide text-white">
            Save 35%
          </span>
          <h3 className="text-lg font-bold text-gray-900">Annual</h3>
          <p className="mt-1 text-sm text-gray-500">
            ≈ $83/month · billed annually
          </p>
          <div className="mt-6 flex items-baseline gap-1.5">
            <span className="text-5xl font-extrabold tracking-tight text-gray-900">
              $999
            </span>
            <span className="text-sm font-medium text-gray-500">/year</span>
          </div>
          <p className="mt-2 inline-flex w-fit rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
            Two months free vs. monthly billing
          </p>
          <ul className="mt-8 space-y-3 text-sm text-gray-600">
            {[
              "Everything in Monthly",
              "Priority early-access slot",
              "First look at new features",
              "Early-bird annual pricing, locked in",
            ].map((f) => (
              <li key={f} className="flex items-start gap-2.5">
                <span className="mt-0.5 text-green-600" aria-hidden="true">
                  ✓
                </span>
                {f}
              </li>
            ))}
          </ul>
          <a
            href="#waitlist"
            className="mt-9 inline-flex items-center justify-center rounded-full bg-green-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-green-600/25 transition hover:bg-green-700"
          >
            Join the waitlist
          </a>
        </div>
      </div>
      <p className="mt-8 text-center text-sm text-gray-400">
        Pricing is for the upcoming public launch — waitlist members are
        notified first.
      </p>
    </section>
  );
}

/* ================================================================== */
/* Waitlist / email capture                                            */
/* ================================================================== */

type WaitlistStatus =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "success"; duplicate: boolean }
  | { kind: "error"; message: string };

function WaitlistSection() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<WaitlistStatus>({ kind: "idle" });

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
      setStatus({
        kind: "error",
        message: "Please enter a valid email address.",
      });
      return;
    }
    setStatus({ kind: "submitting" });
    try {
      const res = await saveEmail({ data: { email: trimmed } });
      setStatus({ kind: "success", duplicate: res.duplicate });
      setEmail("");
    } catch {
      setStatus({
        kind: "error",
        message: "Something went wrong on our end. Please try again.",
      });
    }
  };

  return (
    <section id="waitlist" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6 lg:pb-24">
      <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-green-600 to-green-700 px-6 py-14 text-center shadow-xl shadow-green-600/25 sm:px-12 lg:py-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -right-10 h-64 w-64 rounded-full bg-amber-300/20 blur-2xl"
        />
        <div className="relative mx-auto max-w-xl">
          <h2 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Get Early Access
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-green-50">
            Join the waitlist and be first in line when NutriScan AI opens to
            the public. Early members get priority access and launch pricing.
          </p>

          <form
            onSubmit={onSubmit}
            className="mt-8 flex flex-col gap-3 sm:flex-row"
            noValidate
          >
            <label htmlFor="waitlist-email" className="sr-only">
              Email address
            </label>
            <input
              id="waitlist-email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (status.kind === "error" || status.kind === "success") {
                  setStatus({ kind: "idle" });
                }
              }}
              disabled={status.kind === "submitting"}
              className="w-full rounded-full border border-transparent bg-white px-5 py-3.5 text-base text-gray-900 shadow-sm outline-none placeholder:text-gray-400 focus:border-green-300 focus:ring-4 focus:ring-white/30 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={status.kind === "submitting"}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-gray-900 px-7 py-3.5 text-base font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {status.kind === "submitting" ? (
                <>
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  />
                  Joining…
                </>
              ) : (
                "Join the waitlist"
              )}
            </button>
          </form>

          <div aria-live="polite">
            {status.kind === "error" && (
              <p
                role="alert"
                className="mt-4 rounded-full bg-red-500/15 px-4 py-2.5 text-sm font-medium text-white backdrop-blur"
              >
                {status.message}
              </p>
            )}
            {status.kind === "success" && (
              <p className="mt-4 rounded-full bg-white/15 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur">
                {status.duplicate
                  ? "You're already on the list — we'll be in touch soon!"
                  : "You're in! 🎉 We'll email you the moment early access opens."}
              </p>
            )}
          </div>

          <p className="mt-5 text-xs text-green-100/80">
            No spam, ever. Unsubscribe anytime.
          </p>
        </div>
      </div>
    </section>
  );
}

/* ================================================================== */
/* Footer                                                              */
/* ================================================================== */

function Footer() {
  return (
    <footer className="border-t border-gray-100 bg-gray-50">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-8 sm:flex-row sm:px-6">
        <p className="text-sm font-medium text-gray-500">
          © 2026 NutriScan AI. All rights reserved.
        </p>
        <p className="text-xs text-gray-400">
          Privacy Policy & Terms — placeholder until launch
        </p>
      </div>
    </footer>
  );
}
