// ──── Quick Tools ────

#[tauri::command]
pub fn run_quick_tool(tool_id: String, input: Option<String>) -> Result<String, String> {
    let inp = input.unwrap_or_default();
    match tool_id.as_str() {
        "uuid" => Ok(uuid::Uuid::new_v4().to_string()),

        "password" => {
            use rand::Rng;
            let len: usize = inp.parse().unwrap_or(16).min(128).max(4);
            let charset =
                b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*_-+=";
            let mut rng = rand::thread_rng();
            let pass: String = (0..len)
                .map(|_| charset[rng.gen_range(0..charset.len())] as char)
                .collect();
            Ok(pass)
        }

        "calc" => eval_math(&inp).map(|r| {
            if r.fract() == 0.0 && r.abs() < 1e15 {
                format!("{}", r as i64)
            } else {
                format!("{:.6}", r)
                    .trim_end_matches('0')
                    .trim_end_matches('.')
                    .to_string()
            }
        }),

        "date" => {
            let now = chrono::Local::now();
            Ok(format!(
                "ISO: {}\nDate: {}\nTime: {}\nUnix: {}",
                now.format("%Y-%m-%dT%H:%M:%S%:z"),
                now.format("%d.%m.%Y"),
                now.format("%H:%M:%S"),
                now.timestamp()
            ))
        }

        "lorem" => {
            use rand::seq::SliceRandom;
            use rand::Rng;

            const SENTENCES: &[&str] = &[
                "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
                "Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.",
                "Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris.",
                "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore.",
                "Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia.",
                "Curabitur pretium tincidunt lacus, nulla gravida orci a odio.",
                "Aliquam erat volutpat, donec eu libero sit amet quam egestas semper.",
                "Pellentesque habitant morbi tristique senectus et netus et malesuada fames.",
                "Fusce risus nisl, viverra et tempor et pretium in sapien.",
                "Morbi nec metus, phasellus blandit leo ut odio.",
                "Nam pretium turpis et arcu, duis arcu tortor suscipit eget.",
                "Nulla facilisi, etiam imperdiet nec imperdiet iaculis ipsum.",
                "Aenean ultricies mi vitae est, mauris placerat eleifend leo.",
                "Donec venenatis vulputate lorem, morbi leo risus porta ac.",
                "Vestibulum ante ipsum primis in faucibus orci luctus et ultrices.",
                "Praesent blandit laoreet nibh, fusce convallis metus id felis.",
                "Integer tincidunt, cras dapibus vivamus elementum semper nisi.",
                "Maecenas tempus tellus eget condimentum rhoncus sem quam semper.",
                "Nullam dictum felis eu pede mollis pretium, integer tincidunt.",
                "Phasellus viverra nulla ut metus varius laoreet quisque rutrum.",
            ];

            let s = inp.trim();
            let (count, mode) = if s.contains(':') {
                let parts: Vec<&str> = s.splitn(2, ':').collect();
                let c = parts[0].parse::<usize>().unwrap_or(3);
                let m = parts.get(1).copied().unwrap_or("paragraphs");
                (c, m)
            } else {
                (3, "paragraphs")
            };

            let mut rng = rand::thread_rng();

            match mode {
                "words" => {
                    let count = count.min(200).max(1);
                    let all_words: Vec<&str> = SENTENCES.iter()
                        .flat_map(|s| s.split_whitespace())
                        .collect();
                    let mut selected = Vec::with_capacity(count);
                    for _ in 0..count {
                        if let Some(w) = all_words.choose(&mut rng) {
                            selected.push(*w);
                        }
                    }
                    // Capitalize first word, end with period
                    if let Some(first) = selected.first_mut() {
                        let mut c = first.chars();
                        let cap = match c.next() {
                            Some(f) => f.to_uppercase().to_string() + c.as_str(),
                            None => String::new(),
                        };
                        *first = Box::leak(cap.into_boxed_str());
                    }
                    let mut text = selected.join(" ");
                    // Remove trailing punctuation and add period
                    text = text.trim_end_matches(|c: char| c == '.' || c == ',').to_string();
                    text.push('.');
                    Ok(text)
                }
                "sentences" => {
                    let count = count.min(20).max(1);
                    let mut pool: Vec<&&str> = SENTENCES.iter().collect();
                    let mut result = Vec::with_capacity(count);
                    for _ in 0..count {
                        if pool.is_empty() {
                            pool = SENTENCES.iter().collect();
                        }
                        let idx = rng.gen_range(0..pool.len());
                        result.push(*pool.remove(idx));
                    }
                    Ok(result.join(" "))
                }
                _ => {
                    // paragraphs mode (default)
                    let count = count.min(10).max(1);
                    let mut paragraphs = Vec::with_capacity(count);
                    for _ in 0..count {
                        let para_len = rng.gen_range(3..=6);
                        let mut pool: Vec<&&str> = SENTENCES.iter().collect();
                        let mut para_sentences = Vec::with_capacity(para_len);
                        for _ in 0..para_len {
                            if pool.is_empty() {
                                pool = SENTENCES.iter().collect();
                            }
                            let idx = rng.gen_range(0..pool.len());
                            para_sentences.push(*pool.remove(idx));
                        }
                        paragraphs.push(para_sentences.join(" "));
                    }
                    Ok(paragraphs.join("\n\n"))
                }
            }
        }

        "color" => {
            let s = inp.trim();
            if s.starts_with('#') && (s.len() == 4 || s.len() == 7) {
                let hex = if s.len() == 4 {
                    format!("#{0}{0}{1}{1}{2}{2}", &s[1..2], &s[2..3], &s[3..4])
                } else {
                    s.to_string()
                };
                let r = u8::from_str_radix(&hex[1..3], 16).unwrap_or(0);
                let g = u8::from_str_radix(&hex[3..5], 16).unwrap_or(0);
                let b = u8::from_str_radix(&hex[5..7], 16).unwrap_or(0);
                let (h, s_val, l) = rgb_to_hsl(r, g, b);
                Ok(format!(
                    "HEX: {}\nRGB: rgb({}, {}, {})\nHSL: hsl({}, {}%, {}%)",
                    hex, r, g, b, h, s_val, l
                ))
            } else if s.starts_with("rgb") {
                let nums: Vec<u8> = s
                    .chars()
                    .filter(|c| c.is_ascii_digit() || *c == ',')
                    .collect::<String>()
                    .split(',')
                    .filter_map(|n| n.trim().parse::<u8>().ok())
                    .collect();
                if nums.len() >= 3 {
                    let (r, g, b) = (nums[0], nums[1], nums[2]);
                    let hex = format!("#{:02x}{:02x}{:02x}", r, g, b);
                    let (h, s_val, l) = rgb_to_hsl(r, g, b);
                    Ok(format!(
                        "HEX: {}\nRGB: rgb({}, {}, {})\nHSL: hsl({}, {}%, {}%)",
                        hex, r, g, b, h, s_val, l
                    ))
                } else {
                    Err("Invalid RGB format. Use: rgb(255, 128, 0)".to_string())
                }
            } else {
                Err("Enter a color: #ff5733 or rgb(255, 87, 51)".to_string())
            }
        }

        "base64" => {
            use base64::Engine;
            let engine = base64::engine::general_purpose::STANDARD;
            if inp.len() > 3
                && inp
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '+' || c == '/' || c == '=')
            {
                match engine.decode(&inp) {
                    Ok(bytes) => match String::from_utf8(bytes) {
                        Ok(decoded) => Ok(format!("Decoded:\n{}", decoded)),
                        Err(_) => Ok(format!("Encoded:\n{}", engine.encode(&inp))),
                    },
                    Err(_) => Ok(format!("Encoded:\n{}", engine.encode(&inp))),
                }
            } else {
                Ok(format!("Encoded:\n{}", engine.encode(&inp)))
            }
        }

        "hash" => {
            use sha2::Digest;
            let mut sha = sha2::Sha256::new();
            sha.update(inp.as_bytes());
            let sha256 = hex::encode(sha.finalize());
            let mut md5 = md5::Md5::new();
            md5.update(inp.as_bytes());
            let md5_hash = hex::encode(md5.finalize());
            Ok(format!("MD5: {}\nSHA256: {}", md5_hash, sha256))
        }

        "timestamp" => {
            let s = inp.trim();
            if let Ok(ts) = s.parse::<i64>() {
                if let Some(dt) = chrono::DateTime::from_timestamp(
                    if ts > 1_000_000_000_000 {
                        ts / 1000
                    } else {
                        ts
                    },
                    0,
                ) {
                    let local = dt.with_timezone(&chrono::Local);
                    Ok(format!(
                        "{}\n({})",
                        local.format("%Y-%m-%d %H:%M:%S"),
                        local.format("%d %B %Y, %A")
                    ))
                } else {
                    Err("Invalid timestamp".to_string())
                }
            } else {
                let now = chrono::Utc::now();
                Ok(format!(
                    "Seconds: {}\nMillis: {}",
                    now.timestamp(),
                    now.timestamp_millis()
                ))
            }
        }

        "counter" => {
            let chars = inp.len();
            let chars_no_spaces = inp.chars().filter(|c| !c.is_whitespace()).count();
            let words = inp.split_whitespace().count();
            let lines = if inp.is_empty() {
                0
            } else {
                inp.lines().count()
            };
            Ok(format!(
                "Characters: {} ({} no spaces)\nWords: {}\nLines: {}",
                chars, chars_no_spaces, words, lines
            ))
        }

        "case" => {
            let upper = inp.to_uppercase();
            let lower = inp.to_lowercase();
            let title = inp
                .split_whitespace()
                .map(|w| {
                    let mut c = w.chars();
                    match c.next() {
                        None => String::new(),
                        Some(f) => f.to_uppercase().to_string() + &c.as_str().to_lowercase(),
                    }
                })
                .collect::<Vec<_>>()
                .join(" ");
            let snake = inp
                .trim()
                .split_whitespace()
                .map(|w| w.to_lowercase())
                .collect::<Vec<_>>()
                .join("_");
            let camel = {
                let words: Vec<&str> = inp.trim().split_whitespace().collect();
                let mut result = String::new();
                for (i, w) in words.iter().enumerate() {
                    if i == 0 {
                        result.push_str(&w.to_lowercase());
                    } else {
                        let mut c = w.chars();
                        if let Some(f) = c.next() {
                            result.push_str(&f.to_uppercase().to_string());
                            result.push_str(&c.as_str().to_lowercase());
                        }
                    }
                }
                result
            };
            Ok(format!(
                "UPPER: {}\nlower: {}\nTitle: {}\nsnake: {}\ncamel: {}",
                upper, lower, title, snake, camel
            ))
        }

        "url_encode" => {
            let encoded: String = inp
                .chars()
                .map(|c| {
                    if c.is_ascii_alphanumeric() || "-_.~".contains(c) {
                        c.to_string()
                    } else {
                        format!("%{:02X}", c as u32)
                    }
                })
                .collect();
            let decoded = percent_decode(&inp);
            if decoded != inp {
                Ok(format!("Decoded: {}\nEncoded: {}", decoded, encoded))
            } else {
                Ok(format!("Encoded: {}", encoded))
            }
        }

        "units" => {
            let s = inp.trim().to_lowercase();
            let (num_str, unit): (String, String) = {
                let mut n = String::new();
                let mut u = String::new();
                let mut in_unit = false;
                for c in s.chars() {
                    if !in_unit && (c.is_ascii_digit() || c == '.' || c == '-') {
                        n.push(c);
                    } else {
                        in_unit = true;
                        u.push(c);
                    }
                }
                (n, u.trim().to_string())
            };
            let val: f64 = num_str
                .parse()
                .map_err(|_| "Enter a number + unit, e.g. 5km, 100f, 2.5gb".to_string())?;

            let result = match unit.as_str() {
                "km" | "kilometers" => format!(
                    "{:.2} km = {:.4} mi = {:.2} m = {:.2} ft",
                    val,
                    val * 0.621371,
                    val * 1000.0,
                    val * 3280.84
                ),
                "mi" | "miles" => format!(
                    "{:.2} mi = {:.4} km = {:.2} m = {:.2} ft",
                    val,
                    val * 1.60934,
                    val * 1609.34,
                    val * 5280.0
                ),
                "m" | "meters" => format!(
                    "{:.2} m = {:.2} ft = {:.4} km = {:.4} mi",
                    val,
                    val * 3.28084,
                    val / 1000.0,
                    val / 1609.34
                ),
                "ft" | "feet" | "foot" => format!(
                    "{:.2} ft = {:.4} m = {:.2} in = {:.6} mi",
                    val,
                    val * 0.3048,
                    val * 12.0,
                    val / 5280.0
                ),
                "in" | "inches" | "inch" => format!(
                    "{:.2} in = {:.4} cm = {:.4} ft",
                    val,
                    val * 2.54,
                    val / 12.0
                ),
                "cm" => format!(
                    "{:.2} cm = {:.4} in = {:.4} m",
                    val,
                    val / 2.54,
                    val / 100.0
                ),
                "mm" => format!(
                    "{:.2} mm = {:.4} in = {:.4} cm",
                    val,
                    val / 25.4,
                    val / 10.0
                ),
                "kg" | "kilograms" => format!(
                    "{:.2} kg = {:.4} lb = {:.2} g = {:.4} oz",
                    val,
                    val * 2.20462,
                    val * 1000.0,
                    val * 35.274
                ),
                "lb" | "lbs" | "pounds" => format!(
                    "{:.2} lb = {:.4} kg = {:.2} oz = {:.2} g",
                    val,
                    val * 0.453592,
                    val * 16.0,
                    val * 453.592
                ),
                "g" | "grams" => format!(
                    "{:.2} g = {:.4} oz = {:.4} kg = {:.4} lb",
                    val,
                    val / 28.3495,
                    val / 1000.0,
                    val / 453.592
                ),
                "oz" | "ounces" => format!(
                    "{:.2} oz = {:.4} g = {:.4} lb = {:.4} kg",
                    val,
                    val * 28.3495,
                    val / 16.0,
                    val * 0.0283495
                ),
                "c" | "°c" | "celsius" => format!(
                    "{:.1}°C = {:.1}°F = {:.2} K",
                    val,
                    val * 9.0 / 5.0 + 32.0,
                    val + 273.15
                ),
                "f" | "°f" | "fahrenheit" => format!(
                    "{:.1}°F = {:.1}°C = {:.2} K",
                    val,
                    (val - 32.0) * 5.0 / 9.0,
                    (val - 32.0) * 5.0 / 9.0 + 273.15
                ),
                "k" | "kelvin" => format!(
                    "{:.2} K = {:.1}°C = {:.1}°F",
                    val,
                    val - 273.15,
                    (val - 273.15) * 9.0 / 5.0 + 32.0
                ),
                "l" | "liters" | "litres" => format!(
                    "{:.2} L = {:.4} gal = {:.2} ml = {:.4} fl oz",
                    val,
                    val * 0.264172,
                    val * 1000.0,
                    val * 33.814
                ),
                "gal" | "gallons" => format!(
                    "{:.2} gal = {:.4} L = {:.2} fl oz",
                    val,
                    val * 3.78541,
                    val * 128.0
                ),
                "ml" => format!(
                    "{:.2} ml = {:.4} fl oz = {:.4} L",
                    val,
                    val / 29.5735,
                    val / 1000.0
                ),
                "kmh" | "km/h" | "kph" => format!(
                    "{:.2} km/h = {:.4} mph = {:.4} m/s",
                    val,
                    val * 0.621371,
                    val / 3.6
                ),
                "mph" => format!(
                    "{:.2} mph = {:.4} km/h = {:.4} m/s",
                    val,
                    val * 1.60934,
                    val * 0.44704
                ),
                "gb" => format!(
                    "{:.2} GB = {:.2} MB = {:.0} KB = {:.2} TB",
                    val,
                    val * 1024.0,
                    val * 1048576.0,
                    val / 1024.0
                ),
                "mb" => format!(
                    "{:.2} MB = {:.0} KB = {:.6} GB = {:.0} bytes",
                    val,
                    val * 1024.0,
                    val / 1024.0,
                    val * 1048576.0
                ),
                "kb" => format!(
                    "{:.2} KB = {:.0} bytes = {:.6} MB",
                    val,
                    val * 1024.0,
                    val / 1024.0
                ),
                "tb" => format!(
                    "{:.2} TB = {:.2} GB = {:.0} MB",
                    val,
                    val * 1024.0,
                    val * 1048576.0
                ),
                _ => {
                    return Err(format!(
                        "Unknown unit: '{}'. Try: km, mi, m, ft, kg, lb, c, f, l, gal, gb, mb",
                        unit
                    ))
                }
            };
            Ok(result)
        }

        "date_calc" => {
            use chrono::Datelike;
            let s = inp.trim();
            if s.is_empty() {
                let now = chrono::Local::now();
                let year_start = chrono::NaiveDate::from_ymd_opt(now.year(), 1, 1).unwrap();
                let day_of_year = now
                    .date_naive()
                    .signed_duration_since(year_start)
                    .num_days()
                    + 1;
                let days_left = if now.year() % 4 == 0 { 366 } else { 365 } - day_of_year;
                return Ok(format!(
                    "📅 {}\n🗓 {} {}\n📆 Day {} of {}, {} days left\n⏰ Week {}",
                    now.format("%A, %d %B %Y"),
                    now.format("%H:%M:%S"),
                    now.format("%Z"),
                    day_of_year,
                    now.year(),
                    days_left,
                    now.format("%V")
                ));
            }

            use chrono::NaiveDate;

            if s.starts_with('+') || s.starts_with('-') {
                if let Ok(days) = s.parse::<i64>() {
                    let now = chrono::Local::now().date_naive();
                    let target = now + chrono::Duration::days(days);
                    return Ok(format!(
                        "{} {} {} days = {}\n({})",
                        now.format("%d.%m.%Y"),
                        if days >= 0 { "+" } else { "" },
                        days,
                        target.format("%d.%m.%Y"),
                        target.format("%A, %d %B %Y")
                    ));
                }
            }

            let parts: Vec<&str> = s.split(&['.', '/', '-'][..]).collect();
            if parts.len() == 3 {
                let (d, m, y) = if parts[0].len() == 4 {
                    (
                        parts[2].parse::<u32>().unwrap_or(1),
                        parts[1].parse::<u32>().unwrap_or(1),
                        parts[0].parse::<i32>().unwrap_or(2024),
                    )
                } else {
                    (
                        parts[0].parse::<u32>().unwrap_or(1),
                        parts[1].parse::<u32>().unwrap_or(1),
                        parts[2].parse::<i32>().unwrap_or(2024),
                    )
                };
                if let Some(date) = NaiveDate::from_ymd_opt(y, m, d) {
                    let today = chrono::Local::now().date_naive();
                    let diff = date.signed_duration_since(today).num_days();
                    let weeks = diff.abs() / 7;
                    let months_approx = diff.abs() as f64 / 30.44;
                    let label = if diff > 0 {
                        "in the future"
                    } else if diff < 0 {
                        "ago"
                    } else {
                        "— today!"
                    };
                    return Ok(format!(
                        "📅 {} ({})\n\n{} days {} \n≈ {} weeks, {:.1} months\n\nDay of week: {}",
                        date.format("%d.%m.%Y"),
                        date.format("%A"),
                        diff.abs(),
                        label,
                        weeks,
                        months_approx,
                        date.format("%A")
                    ));
                }
            }

            Err("Enter: +30 (days from now), 25.12.2025, or leave empty for today".to_string())
        }

        "translit" => {
            let s = inp.trim();
            if s.is_empty() {
                return Err("Enter text to transliterate".to_string());
            }
            let has_cyrillic = s.chars().any(|c| ('\u{0400}'..='\u{04FF}').contains(&c));

            if has_cyrillic {
                let result: String = s
                    .chars()
                    .map(|c| {
                        match c {
                            'а' => "a",
                            'б' => "b",
                            'в' => "v",
                            'г' => "g",
                            'д' => "d",
                            'е' => "e",
                            'ё' => "yo",
                            'ж' => "zh",
                            'з' => "z",
                            'и' => "i",
                            'й' => "y",
                            'к' => "k",
                            'л' => "l",
                            'м' => "m",
                            'н' => "n",
                            'о' => "o",
                            'п' => "p",
                            'р' => "r",
                            'с' => "s",
                            'т' => "t",
                            'у' => "u",
                            'ф' => "f",
                            'х' => "kh",
                            'ц' => "ts",
                            'ч' => "ch",
                            'ш' => "sh",
                            'щ' => "shch",
                            'ъ' => "",
                            'ы' => "y",
                            'ь' => "",
                            'э' => "e",
                            'ю' => "yu",
                            'я' => "ya",
                            'А' => "A",
                            'Б' => "B",
                            'В' => "V",
                            'Г' => "G",
                            'Д' => "D",
                            'Е' => "E",
                            'Ё' => "Yo",
                            'Ж' => "Zh",
                            'З' => "Z",
                            'И' => "I",
                            'Й' => "Y",
                            'К' => "K",
                            'Л' => "L",
                            'М' => "M",
                            'Н' => "N",
                            'О' => "O",
                            'П' => "P",
                            'Р' => "R",
                            'С' => "S",
                            'Т' => "T",
                            'У' => "U",
                            'Ф' => "F",
                            'Х' => "Kh",
                            'Ц' => "Ts",
                            'Ч' => "Ch",
                            'Ш' => "Sh",
                            'Щ' => "Shch",
                            'Ъ' => "",
                            'Ы' => "Y",
                            'Ь' => "",
                            'Э' => "E",
                            'Ю' => "Yu",
                            'Я' => "Ya",
                            'і' => "i",
                            'І' => "I",
                            'ї' => "yi",
                            'Ї' => "Yi",
                            'є' => "ye",
                            'Є' => "Ye",
                            'ґ' => "g",
                            'Ґ' => "G",
                            _ => return c.to_string(),
                        }
                        .to_string()
                    })
                    .collect();
                Ok(format!("CYR → LAT:\n{}", result))
            } else {
                let mut result = s.to_string();
                let patterns = [
                    ("shch", "щ"),
                    ("SHCH", "Щ"),
                    ("Shch", "Щ"),
                    ("zh", "ж"),
                    ("Zh", "Ж"),
                    ("ZH", "Ж"),
                    ("kh", "х"),
                    ("Kh", "Х"),
                    ("KH", "Х"),
                    ("ch", "ч"),
                    ("Ch", "Ч"),
                    ("CH", "Ч"),
                    ("sh", "ш"),
                    ("Sh", "Ш"),
                    ("SH", "Ш"),
                    ("ts", "ц"),
                    ("Ts", "Ц"),
                    ("TS", "Ц"),
                    ("yu", "ю"),
                    ("Yu", "Ю"),
                    ("YU", "Ю"),
                    ("ya", "я"),
                    ("Ya", "Я"),
                    ("YA", "Я"),
                    ("yo", "ё"),
                    ("Yo", "Ё"),
                    ("YO", "Ё"),
                    ("ye", "є"),
                    ("Ye", "Є"),
                    ("YE", "Є"),
                    ("yi", "ї"),
                    ("Yi", "Ї"),
                    ("YI", "Ї"),
                ];
                for (lat, cyr) in patterns {
                    result = result.replace(lat, cyr);
                }
                let singles = [
                    ('a', 'а'),
                    ('b', 'б'),
                    ('v', 'в'),
                    ('g', 'г'),
                    ('d', 'д'),
                    ('e', 'е'),
                    ('z', 'з'),
                    ('i', 'і'),
                    ('y', 'й'),
                    ('k', 'к'),
                    ('l', 'л'),
                    ('m', 'м'),
                    ('n', 'н'),
                    ('o', 'о'),
                    ('p', 'п'),
                    ('r', 'р'),
                    ('s', 'с'),
                    ('t', 'т'),
                    ('u', 'у'),
                    ('f', 'ф'),
                    ('A', 'А'),
                    ('B', 'Б'),
                    ('V', 'В'),
                    ('G', 'Г'),
                    ('D', 'Д'),
                    ('E', 'Е'),
                    ('Z', 'З'),
                    ('I', 'І'),
                    ('Y', 'Й'),
                    ('K', 'К'),
                    ('L', 'Л'),
                    ('M', 'М'),
                    ('N', 'Н'),
                    ('O', 'О'),
                    ('P', 'П'),
                    ('R', 'Р'),
                    ('S', 'С'),
                    ('T', 'Т'),
                    ('U', 'У'),
                    ('F', 'Ф'),
                ];
                let result: String = result
                    .chars()
                    .map(|c| {
                        singles
                            .iter()
                            .find(|(l, _)| *l == c)
                            .map(|(_, r)| *r)
                            .unwrap_or(c)
                    })
                    .collect();
                Ok(format!("LAT → CYR:\n{}", result))
            }
        }

        "json_fmt" => {
            let s = inp.trim();
            if s.is_empty() {
                return Err("Paste JSON to format".to_string());
            }
            match serde_json::from_str::<serde_json::Value>(s) {
                Ok(val) => {
                    let pretty = serde_json::to_string_pretty(&val).unwrap_or_default();
                    Ok(format!(
                        "✅ Valid JSON ({} chars → {} pretty)\n\n{}",
                        s.len(),
                        pretty.len(),
                        pretty
                    ))
                }
                Err(e) => Ok(format!("❌ Invalid JSON\n\nError: {}\n\nInput:\n{}", e, s)),
            }
        }

        "regex_test" => {
            let s = inp.trim();
            let (pattern, text) = if s.starts_with('/') {
                if let Some(end) = s[1..].find('/') {
                    let p = &s[1..=end];
                    let t = s[end + 2..].trim();
                    (p.to_string(), t.to_string())
                } else {
                    return Err("Format: /pattern/ text to search".to_string());
                }
            } else if s.contains("|||") {
                let parts: Vec<&str> = s.splitn(2, "|||").collect();
                (
                    parts[0].trim().to_string(),
                    parts
                        .get(1)
                        .map(|s| s.trim().to_string())
                        .unwrap_or_default(),
                )
            } else {
                return Err("Format: /regex/ text  OR  regex|||text".to_string());
            };

            let re = regex::Regex::new(&pattern)
                .map_err(|e| format!("Invalid regex: {}", e))?;

            let captures: Vec<_> = re.find_iter(&text).collect();

            if captures.is_empty() {
                Ok(format!(
                    "Pattern: {}\nText: {}\n\n❌ No matches found",
                    pattern, text
                ))
            } else {
                let mut result =
                    format!("Pattern: {}\n✅ {} match(es)\n\n", pattern, captures.len());
                for (i, m) in captures.iter().enumerate() {
                    result.push_str(&format!(
                        "  #{}: pos {}-{} → \"{}\"\n",
                        i + 1,
                        m.start(),
                        m.end(),
                        m.as_str()
                    ));
                }

                // Show capture groups if the pattern has any
                if re.captures_len() > 1 {
                    result.push_str("\nCapture groups:\n");
                    for (i, cap) in re.captures_iter(&text).enumerate() {
                        result.push_str(&format!("  Match #{}:\n", i + 1));
                        for g in 1..cap.len() {
                            if let Some(m) = cap.get(g) {
                                result.push_str(&format!(
                                    "    Group {}: \"{}\"\n",
                                    g,
                                    m.as_str()
                                ));
                            }
                        }
                    }
                }

                Ok(result)
            }
        }

        _ => Err(format!("Unknown tool: {}", tool_id)),
    }
}

pub fn rgb_to_hsl(r: u8, g: u8, b: u8) -> (u16, u16, u16) {
    let r = r as f64 / 255.0;
    let g = g as f64 / 255.0;
    let b = b as f64 / 255.0;
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let l = (max + min) / 2.0;
    if (max - min).abs() < 1e-6 {
        return (0, 0, (l * 100.0) as u16);
    }
    let d = max - min;
    let s = if l > 0.5 {
        d / (2.0 - max - min)
    } else {
        d / (max + min)
    };
    let h = if (max - r).abs() < 1e-6 {
        ((g - b) / d + if g < b { 6.0 } else { 0.0 }) / 6.0
    } else if (max - g).abs() < 1e-6 {
        ((b - r) / d + 2.0) / 6.0
    } else {
        ((r - g) / d + 4.0) / 6.0
    };
    ((h * 360.0) as u16, (s * 100.0) as u16, (l * 100.0) as u16)
}

fn eval_math(expr: &str) -> Result<f64, String> {
    let tokens: Vec<char> = expr.chars().filter(|c| !c.is_whitespace()).collect();
    let mut pos = 0;
    let result = parse_expr(&tokens, &mut pos)?;
    if pos < tokens.len() {
        return Err(format!("Unexpected character: {}", tokens[pos]));
    }
    Ok(result)
}

fn parse_expr(tokens: &[char], pos: &mut usize) -> Result<f64, String> {
    let mut left = parse_term(tokens, pos)?;
    while *pos < tokens.len() && (tokens[*pos] == '+' || tokens[*pos] == '-') {
        let op = tokens[*pos];
        *pos += 1;
        let right = parse_term(tokens, pos)?;
        left = if op == '+' {
            left + right
        } else {
            left - right
        };
    }
    Ok(left)
}

fn parse_term(tokens: &[char], pos: &mut usize) -> Result<f64, String> {
    let mut left = parse_power(tokens, pos)?;
    while *pos < tokens.len() && (tokens[*pos] == '*' || tokens[*pos] == '/' || tokens[*pos] == '%')
    {
        let op = tokens[*pos];
        *pos += 1;
        let right = parse_power(tokens, pos)?;
        left = match op {
            '*' => left * right,
            '/' => {
                if right == 0.0 {
                    return Err("Division by zero".to_string());
                }
                left / right
            }
            '%' => left % right,
            _ => unreachable!(),
        };
    }
    Ok(left)
}

fn parse_power(tokens: &[char], pos: &mut usize) -> Result<f64, String> {
    let base = parse_unary(tokens, pos)?;
    if *pos < tokens.len() && tokens[*pos] == '^' {
        *pos += 1;
        let exp = parse_power(tokens, pos)?;
        Ok(base.powf(exp))
    } else {
        Ok(base)
    }
}

fn parse_unary(tokens: &[char], pos: &mut usize) -> Result<f64, String> {
    if *pos < tokens.len() && tokens[*pos] == '-' {
        *pos += 1;
        Ok(-parse_atom(tokens, pos)?)
    } else {
        parse_atom(tokens, pos)
    }
}

fn parse_atom(tokens: &[char], pos: &mut usize) -> Result<f64, String> {
    if *pos >= tokens.len() {
        return Err("Unexpected end of expression".to_string());
    }
    if tokens[*pos] == '(' {
        *pos += 1;
        let val = parse_expr(tokens, pos)?;
        if *pos < tokens.len() && tokens[*pos] == ')' {
            *pos += 1;
        } else {
            return Err("Missing closing parenthesis".to_string());
        }
        return Ok(val);
    }
    let start = *pos;
    while *pos < tokens.len() && (tokens[*pos].is_ascii_digit() || tokens[*pos] == '.') {
        *pos += 1;
    }
    if start == *pos {
        return Err(format!("Expected number at position {}", start));
    }
    let num_str: String = tokens[start..*pos].iter().collect();
    num_str
        .parse::<f64>()
        .map_err(|_| format!("Invalid number: {}", num_str))
}

fn percent_decode(input: &str) -> String {
    let mut result = String::new();
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(b) = u8::from_str_radix(&input[i + 1..i + 3], 16) {
                result.push(b as char);
                i += 3;
                continue;
            }
        }
        result.push(bytes[i] as char);
        i += 1;
    }
    result
}
