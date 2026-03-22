# ClipNova — Local AI Models: Research & Recommendation

> **Date:** 2026-03-21
> **Status:** Updated after re-checking real 6 GB constraints
> **Runtime:** llama.cpp sidecar (`clipnova-ai-worker.exe`) — see [LOCAL_AI_SPEC.md](/E:/Clipnova/LOCAL_AI_SPEC.md)

---

## 1. Главный вывод

Для ClipNova нельзя выбирать модели по принципу "самая большая, которая звучит круто".
Нужен стек, который:

- честно работает на массовом железе;
- быстрый на коротких интерактивных задачах;
- хорошо дружит с llama.cpp;
- не требует облака для базового полезного UX;
- не обещает невозможное для 6 GB VRAM.

Поэтому итоговая рекомендация такая:

- для **6 GB VRAM** основной generation-дефолт: `Qwen3-4B-Instruct-2507`
- всё остальное в этом классе — **альтернативы на выбор**, а не лучший обязательный дефолт
- выбор профиля должен учитывать не только VRAM, но и **реальный benchmark**

---

## 2. Почему именно так

### 2.1 Что оказалось неверным

Формулировка вида:

`Qwen3-30B-A3B MoE (Q4, 3.5 GB)`

неподходящая как продуктовая рекомендация для 6 GB:

- `3.3B active` у MoE не означает, что вся модель весит как 3.3B;
- total-weights всё равно намного тяжелее;
- это не честный baseline для массового 6 GB железа.

### 2.2 Что нужно ClipNova на практике

ClipNova в локальном AI в первую очередь решает:

- semantic search
- categorization / tagging
- summary
- rewrite / cleanup / grammar
- translation
- Compose transforms
- позже OCR / image understanding

Для этих задач важнее:

- хорошее следование инструкциям;
- стабильный short-form output;
- приемлемая latency;
- низкий риск OOM;
- reproducible local deployment.

---

## 3. Правило выбора профиля

> [!IMPORTANT]
> **VRAM — это только первый фильтр, а не финальная истина.**
>
> Финальный выбор профиля должен делаться после:
>
> - hardware probe;
> - backend probe (`CUDA / Vulkan / CPU`);
> - короткого benchmark run;
> - оценки реальной скорости, cold start и memory headroom.

Это особенно важно для:

- мощных iGPU;
- Windows on ARM;
- будущего Apple Silicon профиля;
- систем, где паспортная VRAM сама по себе не описывает реальный usable local-AI tier.

---

## 4. Рекомендуемые профили

## 4.1 Профиль: 6 GB VRAM

Это **главный рекомендуемый baseline** для первой настоящей local-first версии ClipNova.

### Generation

- **Recommended default:** `Qwen3-4B-Instruct-2507`
- **Alternatives:** `Phi-4-mini-instruct`, `Gemma 3 4B IT`, `SmolLM3-3B`

### Embedding

- **Recommended default:** `nomic-embed-text-v2-moe`
- **Alternatives:** `BGE-M3`, `Qwen3-Embedding-0.6B`, `EmbeddingGemma-300M`

### OCR / Vision

- **Recommended future default for 6 GB class:** `Moondream 2`
- **Alternatives:** `Qwen2.5-VL-3B-Instruct`, `MiniCPM-V-4.0`

### Почему именно так

`Qwen3-4B-Instruct-2507` выглядит лучшим дефолтом для 6 GB, потому что:

- это уже современный instruct-класс, а не tiny fallback;
- он реалистичнее для массового железа, чем 8B и тем более 30B-A3B;
- он хорошо подходит под реальные clipnova-задачи;
- на нём удобнее тестировать и строить первый production baseline.

`nomic-embed-text-v2-moe` — лучший operational default для embedding, потому что:

- есть официальный GGUF-path;
- понятный local deployment;
- хороший баланс качества и размера;
- подходит и для GPU, и для CPU/iGPU fallback.

`Moondream 2` как будущий 6 GB OCR-default выглядит наиболее реалистично, потому что:

- это компактный vision-класс;
- он лучше соответствует ограничению 6 GB, чем более тяжёлые OCR/VLM варианты;
- его проще честно продавать как "локальный OCR на обычной карте".

---

## 4.2 Профиль: 8+ GB VRAM

Это **balanced/quality profile** для пользователей с запасом по памяти.

### Generation

- **Recommended default:** `Qwen3-8B`
- **Alternatives:** `Qwen3-4B-Instruct-2507`, `Gemma 3 4B IT`, `Phi-4-mini-instruct`

### Embedding

- **Recommended default:** `nomic-embed-text-v2-moe`
- **Alternatives:** `BGE-M3`, `Qwen3-Embedding-0.6B`

### OCR / Vision

- **Recommended default:** `Qwen2.5-VL-3B-Instruct`
- **Alternatives:** `Moondream 2`, `MiniCPM-V-4.0`

### Смысл профиля

- generation становится заметно сильнее, чем на 4B baseline;
- embedding всё ещё не обязан становиться тяжелее по умолчанию;
- vision уже может быть реально usable, но всё ещё не должен быть mandatory pack.

---

## 4.3 Профиль: 16+ GB VRAM

Это **advanced / workstation profile**.

### Generation

- **Recommended default:** `Qwen3-8B`
- **Heavy optional alternative:** `Qwen3-30B-A3B-Instruct-2507`
- **Additional alternatives:** `Gemma 3 12B`, `Qwen3-4B-Instruct-2507`

### Embedding

- **Recommended default:** `nomic-embed-text-v2-moe`
- **Quality alternative:** `BGE-M3`

### OCR / Vision

- **Recommended default:** `MiniCPM-V-4.0`
- **Alternatives:** `Qwen2.5-VL-3B-Instruct`, `Moondream 2`

### Важная оговорка

Даже на `16+ GB` я бы не делал `Qwen3-30B-A3B-Instruct-2507` автоматическим дефолтом.

Правильнее так:

- safe default: `Qwen3-8B`
- heavy opt-in: `Qwen3-30B-A3B-Instruct-2507`
- включать heavy tier только после benchmark-confirmed pass

---

## 4.4 Профиль: 4 GB dGPU

Это отдельный профиль, не просто "почти 6 GB".

### Generation

- **Recommended default:** `Phi-4-mini-instruct`
- **Alternatives:** `SmolLM3-3B`, `Qwen3-1.7B`, `Qwen3-4B-Instruct-2507` only if benchmark passes comfortably

### Embedding

- **Recommended default:** `nomic-embed-text-v2-moe`
- **Alternatives:** `EmbeddingGemma-300M`, `E5-small`

### OCR / Vision

- **Recommended default:** disabled by default
- **Experimental alternatives:** `Moondream 2` only if benchmark passes

### Смысл профиля

- generation здесь уже должен быть очень осторожным;
- embedding остаётся главной локальной победой;
- OCR/vision не надо обещать по умолчанию.

---

## 4.5 Профиль: no dGPU / CPU-first / strong iGPU

Это отдельный класс, где одна цифра VRAM вообще почти ничего не объясняет.

### Generation

- **Recommended default:** disabled by default
- **Experimental alternatives after benchmark:** `SmolLM3-3B`, `Qwen3-1.7B`, `Phi-4-mini-instruct`

### Embedding

- **Recommended default:** `nomic-embed-text-v2-moe`
- **Alternatives:** `EmbeddingGemma-300M`, `E5-small`

### OCR / Vision

- **Recommended default:** disabled by default

### Смысл профиля

- semantic search и retrieval должны работать даже здесь;
- generation включается только если benchmark подтверждает, что UX не разваливается;
- сильные iGPU и ARM-платформы обязаны проходить через тот же benchmark policy, а не через жёсткие предрассудки по классу железа.

---

## 5. Что считать дефолтом по ланам

### Generation defaults

| Hardware tier | Recommended default | Alternatives |
|---|---|---|
| 6 GB | `Qwen3-4B-Instruct-2507` | `Phi-4-mini-instruct`, `Gemma 3 4B IT`, `SmolLM3-3B` |
| 8+ GB | `Qwen3-8B` | `Qwen3-4B-Instruct-2507`, `Gemma 3 4B IT` |
| 16+ GB | `Qwen3-8B` | `Qwen3-30B-A3B-Instruct-2507`, `Gemma 3 12B` |
| 4 GB | `Phi-4-mini-instruct` | `SmolLM3-3B`, `Qwen3-1.7B` |
| No dGPU | disabled by default | benchmark-gated experimental only |

### Embedding defaults

| Hardware tier | Recommended default | Alternatives |
|---|---|---|
| 6 GB | `nomic-embed-text-v2-moe` | `BGE-M3`, `Qwen3-Embedding-0.6B`, `EmbeddingGemma-300M` |
| 8+ GB | `nomic-embed-text-v2-moe` | `BGE-M3`, `Qwen3-Embedding-0.6B` |
| 16+ GB | `nomic-embed-text-v2-moe` | `BGE-M3` |
| 4 GB | `nomic-embed-text-v2-moe` | `EmbeddingGemma-300M`, `E5-small` |
| No dGPU | `nomic-embed-text-v2-moe` | `EmbeddingGemma-300M`, `E5-small` |

### OCR defaults

| Hardware tier | Recommended default | Alternatives |
|---|---|---|
| 6 GB | `Moondream 2` | `Qwen2.5-VL-3B-Instruct`, `MiniCPM-V-4.0` |
| 8+ GB | `Qwen2.5-VL-3B-Instruct` | `Moondream 2`, `MiniCPM-V-4.0` |
| 16+ GB | `MiniCPM-V-4.0` | `Qwen2.5-VL-3B-Instruct`, `Moondream 2` |
| 4 GB | disabled by default | `Moondream 2` only if benchmark passes |
| No dGPU | disabled by default | none by default |

---

## 6. Benchmark policy

> [!IMPORTANT]
> Benchmark обязателен перед финальной авто-рекомендацией профиля.

Что нужно мерить:

- cold start load time;
- warm start latency;
- throughput на коротком generation task;
- embedding throughput;
- peak memory;
- OOM stability;
- cancel responsiveness.

### Базовая логика выбора

1. Сначала hardware probe
2. Потом backend probe (`CUDA / Vulkan / CPU`)
3. Потом короткий benchmark
4. Потом recommendation:
   - `Recommended`
   - `Recommended with warnings`
   - `Experimental`
   - `Unavailable`

Это особенно важно для:

- AMD/Intel iGPU;
- Windows on ARM;
- будущего Apple Silicon профиля;
- систем, где реальный local AI tier выше или ниже, чем кажется по одному только числу VRAM.

---

## 7. Что теперь считать правильной продуктовой формулировкой

**Правильно:**

- `6 GB recommended baseline = Qwen3-4B-Instruct-2507`
- `Qwen3-8B = upgrade for stronger GPUs`
- `Qwen3-30B-A3B-Instruct-2507 = advanced heavy option`
- `embedding default = nomic-embed-text-v2-moe`
- `OCR default depends on hardware tier and comes after benchmark`

**Неправильно:**

- `Qwen3-30B-A3B is the 6 GB default`
- `one universal best model for all GPUs`
- `VRAM alone decides the final profile`

---

## 8. Что это значит для LOCAL_AI_SPEC.md

Спеку теперь надо трактовать так:

- `6 GB baseline` — главный продуктовый путь;
- `8+` и `16+` — отдельные quality profiles;
- `4 GB` и `no dGPU` — отдельные degraded/benchmark-gated profiles;
- `benchmark first, VRAM second`;
- OCR/vision входит позже и только после отдельной validation loop.

---

## 9. Sources checked on 2026-03-21

- [Qwen3 official repo](https://github.com/QwenLM/Qwen3)
- [Qwen3 official blog](https://qwenlm.github.io/blog/qwen3/)
- [Qwen3-4B-Instruct-2507 model card](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507)
- [Qwen3-30B-A3B-Instruct-2507 model card](https://huggingface.co/Qwen/Qwen3-30B-A3B-Instruct-2507)
- [Phi-4-mini-instruct model card](https://huggingface.co/microsoft/Phi-4-mini-instruct)
- [SmolLM3-3B model card](https://huggingface.co/HuggingFaceTB/SmolLM3-3B)
- [nomic-embed-text-v2-moe-GGUF model card](https://huggingface.co/nomic-ai/nomic-embed-text-v2-moe-GGUF)
- [BGE-M3 model card](https://huggingface.co/BAAI/bge-m3)
- [Gemma 3 model card](https://ai.google.dev/gemma/docs/core/model_card_3)
- [Qwen2.5-VL-3B-Instruct model card](https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct)
- [Moondream 2 model card](https://huggingface.co/vikhyatk/moondream2)
