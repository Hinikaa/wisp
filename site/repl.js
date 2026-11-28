(function () {
  "use strict";

  var WISP_VERSION = "3.3.0";

  var PRESETS = [
    { label: "files | sort_by", cmd: "files | where name ~= %.cpp$ | sort_by size desc | take 5 | cols name size" },
    { label: "procs", cmd: "procs | sort_by mem_kb desc | take 4" },
    { label: "from_json", cmd: "printf '[{\"name\":\"wisp\",\"stars\":15,\"lang\":\"C++17\"}]' | from_json" },
    { label: "typo hint", cmd: "fiels" },
    { label: ":lua", cmd: ":1 + 2 * 20" }
  ];

  var history = [
    "files | where name ~= %.cpp$ | sort_by size desc | take 5 | cols name size",
    "procs | sort_by mem_kb desc | take 4"
  ];

  var lastStatus = 0;

  var VIRTUAL_FILES = [
    { name: ".gitignore", type: "file", size: 141, mtime: "2026-11-28 01:43", hidden: true },
    { name: "Makefile", type: "file", size: 2890, mtime: "2026-11-28 11:26" },
    { name: "README.md", type: "file", size: 10240, mtime: "2026-11-28 11:30" },
    { name: "examples", type: "dir", size: 4096, mtime: "2026-11-28 11:27" },
    { name: "executor.cpp", type: "file", size: 54177, mtime: "2026-11-28 11:27" },
    { name: "flake.nix", type: "file", size: 1180, mtime: "2026-11-28 11:26" },
    { name: "lexer.cpp", type: "file", size: 5836, mtime: "2026-11-26 20:31" },
    { name: "linenoise.c", type: "file", size: 86505, mtime: "2026-11-28 01:51" },
    { name: "lua_env.cpp", type: "file", size: 35596, mtime: "2026-11-28 11:28" },
    { name: "main.cpp", type: "file", size: 14378, mtime: "2026-11-28 11:26" },
    { name: "parser.cpp", type: "file", size: 4032, mtime: "2026-07-30 17:14" }
  ];

  var VIRTUAL_PROCS = [
    { pid: 1, name: "systemd", state: "S", mem_kb: 14280 },
    { pid: 412, name: "dbus-daemon", state: "S", mem_kb: 6120 },
    { pid: 1840, name: "sway", state: "S", mem_kb: 84320 },
    { pid: 2910, name: "ghostty", state: "S", mem_kb: 112400 },
    { pid: 4102, name: "wisp", state: "R", mem_kb: 2940 },
    { pid: 5699, name: "firefox", state: "S", mem_kb: 458120 }
  ];

  var BUILTIN_NAMES = [
    "clear", "echo", "help", "history", "printf", "pwd", "type", "uname", "whoami"
  ];

  var PRELUDE_NAMES = [
    "cols", "count", "files", "from_csv", "from_json", "lines",
    "procs", "skip", "sort_by", "take", "to_json", "where"
  ];

  var EXTERNAL_NAMES = [
    "cat", "curl", "git", "grep", "head", "ls", "make", "wc"
  ];

  var PRIMARY_KEYS = {
    pid: 0, id: 1, name: 2, type: 3, state: 4, size: 5, mem_kb: 6, mtime: 7
  };

  function isPlainRecord(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function isRecordList(v) {
    if (!Array.isArray(v) || v.length === 0) return false;
    for (var i = 0; i < v.length; i++) {
      if (!isPlainRecord(v[i]) || Object.keys(v[i]).length === 0) return false;
    }
    return true;
  }

  function keyLess(a, b) {
    var ra = Object.prototype.hasOwnProperty.call(PRIMARY_KEYS, a) ? PRIMARY_KEYS[a] : 100;
    var rb = Object.prototype.hasOwnProperty.call(PRIMARY_KEYS, b) ? PRIMARY_KEYS[b] : 100;
    if (ra !== rb) return ra - rb;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  function scalarString(v) {
    if (v === null || v === undefined) return "nil";
    if (typeof v === "boolean") return v ? "true" : "false";
    if (typeof v === "number") {
      if (Number.isNaN(v)) return "nan";
      if (v === Infinity) return "inf";
      if (v === -Infinity) return "-inf";
      return String(v);
    }
    return String(v);
  }

  function padCell(s, width, right) {
    var pad = width > s.length ? width - s.length : 0;
    var spaces = pad > 0 ? " ".repeat(pad) : "";
    return right ? spaces + s : s + spaces;
  }

  function renderPrettyTable(rows) {
    var cols = [];
    var seen = Object.create(null);
    for (var r = 0; r < rows.length; r++) {
      var keys = Object.keys(rows[r]);
      for (var k = 0; k < keys.length; k++) {
        if (!seen[keys[k]]) {
          seen[keys[k]] = true;
          cols.push(keys[k]);
        }
      }
    }
    if (cols.length === 0) return "";
    cols.sort(keyLess);

    var widths = new Array(cols.length);
    var numeric = new Array(cols.length);
    for (var c = 0; c < cols.length; c++) {
      widths[c] = cols[c].length;
      numeric[c] = true;
    }

    var cells = new Array(rows.length);
    for (var r2 = 0; r2 < rows.length; r2++) {
      cells[r2] = new Array(cols.length);
      for (var c2 = 0; c2 < cols.length; c2++) {
        var key = cols[c2];
        if (!Object.prototype.hasOwnProperty.call(rows[r2], key) || rows[r2][key] === undefined) {
          cells[r2][c2] = "";
          continue;
        }
        var val = rows[r2][key];
        if (typeof val !== "number") numeric[c2] = false;
        var text = scalarString(val);
        cells[r2][c2] = text;
        if (text.length > widths[c2]) widths[c2] = text.length;
      }
    }

    var out = [];
    var header = [];
    var rule = [];
    for (var c3 = 0; c3 < cols.length; c3++) {
      header.push(padCell(cols[c3], widths[c3], numeric[c3]));
      rule.push("\u2500".repeat(widths[c3]));
    }
    out.push(header.join("  "));
    out.push(rule.join("  "));

    for (var r3 = 0; r3 < rows.length; r3++) {
      var line = [];
      for (var c4 = 0; c4 < cols.length; c4++) {
        line.push(padCell(cells[r3][c4], widths[c4], numeric[c4]));
      }
      out.push(line.join("  "));
    }
    return out.join("\n") + "\n";
  }

  function renderPrettyRecord(rec) {
    var keys = Object.keys(rec).sort(keyLess);
    if (keys.length === 0) return "";
    var maxKey = 0;
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].length > maxKey) maxKey = keys[i].length;
    }
    var out = [];
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      out.push(k + " ".repeat(maxKey - k.length + 2) + scalarString(rec[k]));
    }
    return out.join("\n") + "\n";
  }

  function renderRecordLine(rec) {
    var keys = Object.keys(rec).sort(keyLess);
    var parts = [];
    for (var i = 0; i < keys.length; i++) {
      parts.push(keys[i] + "=" + scalarString(rec[keys[i]]));
    }
    return parts.join(" ");
  }

  function renderValue(v, pretty) {
    if (v === null || v === undefined) return "";
    if (Array.isArray(v)) {
      if (pretty && isRecordList(v)) return renderPrettyTable(v);
      var out = [];
      for (var i = 0; i < v.length; i++) {
        if (isPlainRecord(v[i])) out.push(renderRecordLine(v[i]));
        else out.push(scalarString(v[i]));
      }
      return out.length > 0 ? out.join("\n") + "\n" : "";
    }
    if (isPlainRecord(v)) {
      var keys = Object.keys(v);
      if (pretty && keys.length > 0) return renderPrettyRecord(v);
      return renderRecordLine(v) + "\n";
    }
    return scalarString(v) + "\n";
  }

  function stripTrailingNewline(s) {
    return s.endsWith("\n") ? s.slice(0, -1) : s;
  }

  function toLinesArray(raw) {
    if (Array.isArray(raw)) return raw;
    if (raw === null || raw === undefined || raw === "") return [];
    var s = String(raw);
    var parts = s.split("\n");
    if (parts.length > 0 && parts[parts.length - 1] === "" && s.endsWith("\n")) {
      parts.pop();
    }
    return parts;
  }

  function parseNumber(v) {
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v !== "string") return null;
    var trimmed = v.trim();
    if (trimmed === "") return null;
    var n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }

  function escapeRegExpChar(ch) {
    return /[\\^$.*+?()[\]{}|]/.test(ch) ? "\\" + ch : ch;
  }

  function luaEscapeClass(ch) {
    switch (ch) {
      case "d": return "[0-9]";
      case "D": return "[^0-9]";
      case "a": return "[A-Za-z]";
      case "A": return "[^A-Za-z]";
      case "w": return "[A-Za-z0-9]";
      case "W": return "[^A-Za-z0-9]";
      case "s": return "[\\t\\n\\v\\f\\r ]";
      case "S": return "[^\\t\\n\\v\\f\\r ]";
      case "l": return "[a-z]";
      case "L": return "[^a-z]";
      case "u": return "[A-Z]";
      case "U": return "[^A-Z]";
      case "x": return "[0-9A-Fa-f]";
      case "X": return "[^0-9A-Fa-f]";
      case "c": return "[\\x00-\\x1f\\x7f]";
      case "p": return "[!\"#$%&'()*+,\\-./:;<=>?@[\\\\\\]^_`{|}~]";
      case "P": return "[^!\"#$%&'()*+,\\-./:;<=>?@[\\\\\\]^_`{|}~]";
      default: return escapeRegExpChar(ch);
    }
  }

  function luaPatternToRegExp(pat) {
    var src = String(pat || "");
    var out = "";
    var i = 0;
    while (i < src.length) {
      var ch = src[i];
      if (ch === "%") {
        if (i + 1 < src.length) {
          out += luaEscapeClass(src[i + 1]);
          i += 2;
        } else {
          out += "%";
          i += 1;
        }
      } else if (ch === "[") {
        out += "[";
        i += 1;
        if (i < src.length && src[i] === "^") {
          out += "^";
          i += 1;
        }
        if (i < src.length && src[i] === "]") {
          out += "\\]";
          i += 1;
        }
        while (i < src.length && src[i] !== "]") {
          if (src[i] === "%" && i + 1 < src.length) {
            var cls = luaEscapeClass(src[i + 1]);
            out += cls.startsWith("[") && cls.endsWith("]") && !cls.startsWith("[^")
              ? cls.slice(1, -1)
              : escapeRegExpChar(src[i + 1]);
            i += 2;
          } else if (src[i] === "\\") {
            out += "\\\\";
            i += 1;
          } else {
            out += src[i];
            i += 1;
          }
        }
        if (i < src.length && src[i] === "]") {
          out += "]";
          i += 1;
        }
      } else if (ch === "\\") {
        out += "\\\\";
        i += 1;
      } else {
        out += ch;
        i += 1;
      }
    }
    try {
      return new RegExp(out);
    } catch (_err) {
      return new RegExp(src.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"));
    }
  }

  function tokenizePipeline(input) {
    var stages = [];
    var current = [];
    var token = "";
    var hasToken = false;
    var i = 0;

    function flushToken() {
      if (hasToken) {
        current.push(token);
        token = "";
        hasToken = false;
      }
    }

    while (i < input.length) {
      var ch = input[i];
      if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
        flushToken();
        i += 1;
      } else if (ch === "|") {
        flushToken();
        if (current.length === 0) {
          return { error: "wisp: syntax error near unexpected token '|'" };
        }
        stages.push(current);
        current = [];
        i += 1;
      } else if (ch === "'") {
        hasToken = true;
        i += 1;
        while (i < input.length && input[i] !== "'") {
          token += input[i];
          i += 1;
        }
        if (i >= input.length) {
          return { error: "wisp: syntax error: unterminated single quote" };
        }
        i += 1;
      } else if (ch === "\"") {
        hasToken = true;
        i += 1;
        while (i < input.length && input[i] !== "\"") {
          if (input[i] === "\\" && i + 1 < input.length) {
            var next = input[i + 1];
            if (next === "\\" || next === "\"") {
              token += next;
              i += 2;
            } else if (next === "n") {
              token += "\n";
              i += 2;
            } else if (next === "t") {
              token += "\t";
              i += 2;
            } else {
              token += "\\" + next;
              i += 2;
            }
          } else {
            token += input[i];
            i += 1;
          }
        }
        if (i >= input.length) {
          return { error: "wisp: syntax error: unterminated double quote" };
        }
        i += 1;
      } else if (ch === "\\") {
        hasToken = true;
        if (i + 1 < input.length) {
          token += input[i + 1];
          i += 2;
        } else {
          token += "\\";
          i += 1;
        }
      } else {
        hasToken = true;
        token += ch;
        i += 1;
      }
    }

    flushToken();
    if (current.length === 0) {
      return { error: "wisp: syntax error near unexpected token '|'" };
    }
    stages.push(current);
    return { stages: stages };
  }

  function unescapePrintfText(s) {
    var out = "";
    for (var i = 0; i < s.length; i++) {
      if (s[i] === "\\" && i + 1 < s.length) {
        var c = s[i + 1];
        if (c === "n") { out += "\n"; i++; continue; }
        if (c === "t") { out += "\t"; i++; continue; }
        if (c === "r") { out += "\r"; i++; continue; }
        if (c === "\\") { out += "\\"; i++; continue; }
        if (c === "\"") { out += "\""; i++; continue; }
      }
      out += s[i];
    }
    return out;
  }

  function formatPrintf(args) {
    if (args.length === 0) return "";
    var fmt = unescapePrintfText(args[0]);
    if (args.length === 1) return fmt.replace(/%%/g, "%");
    var idx = 1;
    return fmt.replace(/%([%sdif])/g, function (_, spec) {
      if (spec === "%") return "%";
      var arg = idx < args.length ? args[idx++] : "";
      if (spec === "d" || spec === "i") {
        var n = parseInt(arg, 10);
        return String(Number.isNaN(n) ? 0 : n);
      }
      if (spec === "f") {
        var f = parseFloat(arg);
        return String(Number.isNaN(f) ? 0 : f);
      }
      return String(arg);
    });
  }

  function parseCsvRows(rawLines, delim) {
    var sep = typeof delim === "string" && delim.length > 0 ? delim[0] : ",";
    function splitRow(line) {
      var fields = [];
      var i = 0;
      var n = line.length;
      if (n === 0) return fields;
      while (i <= n) {
        if (i < n && line[i] === "\"") {
          i += 1;
          var cell = "";
          while (i < n) {
            if (line[i] === "\"") {
              if (i + 1 < n && line[i + 1] === "\"") {
                cell += "\"";
                i += 2;
              } else {
                i += 1;
                break;
              }
            } else {
              cell += line[i];
              i += 1;
            }
          }
          fields.push(cell);
          if (i < n && line[i] === sep) {
            i += 1;
            if (i === n) {
              fields.push("");
              break;
            }
          } else {
            break;
          }
        } else {
          var nxt = line.indexOf(sep, i);
          if (nxt !== -1) {
            fields.push(line.slice(i, nxt));
            i = nxt + 1;
            if (i === n) {
              fields.push("");
              break;
            }
          } else {
            fields.push(line.slice(i));
            break;
          }
        }
      }
      return fields;
    }

    var headers = null;
    var out = [];
    for (var r = 0; r < rawLines.length; r++) {
      var clean = String(rawLines[r]).replace(/\r$/, "");
      if (clean === "") continue;
      var row = splitRow(clean);
      if (!headers) {
        headers = row;
      } else {
        var rec = {};
        for (var c = 0; c < headers.length; c++) {
          var v = c < row.length ? row[c] : "";
          var num = parseNumber(v);
          rec[headers[c]] = num !== null ? num : v;
        }
        out.push(rec);
      }
    }
    return out;
  }

  function runPreludeStage(cmd, args, input, hasInput) {
    if (cmd === "files") {
      var showAll = false;
      var dir = ".";
      for (var i = 0; i < args.length; i++) {
        if (args[i] === "-a" || args[i] === "--all") showAll = true;
        else dir = args[i];
      }
      if (dir !== "." && dir !== "./" && dir !== "/home/hina/wisp") {
        return { error: "wisp: files: " + dir + ": No such file or directory" };
      }
      var rows = [];
      for (var j = 0; j < VIRTUAL_FILES.length; j++) {
        var f = VIRTUAL_FILES[j];
        if (!showAll && f.hidden) continue;
        rows.push({ name: f.name, type: f.type, size: f.size, mtime: f.mtime });
      }
      return { value: rows };
    }

    if (cmd === "procs") {
      var procs = [];
      for (var p = 0; p < VIRTUAL_PROCS.length; p++) {
        var pr = VIRTUAL_PROCS[p];
        procs.push({ pid: pr.pid, name: pr.name, state: pr.state, mem_kb: pr.mem_kb });
      }
      return { value: procs };
    }

    if (cmd === "where") {
      if (!Array.isArray(input)) return { value: [] };
      if (args.length === 0) {
        return { error: "wisp: where: usage: where <pattern> | where <field> <op> <val>" };
      }
      if (args.length === 1) {
        var rxAny = luaPatternToRegExp(args[0]);
        var outAny = [];
        for (var w = 0; w < input.length; w++) {
          var row = input[w];
          if (isPlainRecord(row)) {
            var keys = Object.keys(row);
            for (var k = 0; k < keys.length; k++) {
              if (rxAny.test(scalarString(row[keys[k]]))) {
                outAny.push(row);
                break;
              }
            }
          } else if (rxAny.test(scalarString(row))) {
            outAny.push(row);
          }
        }
        return { value: outAny };
      }
      if (args.length < 3) {
        return { error: "wisp: where: usage: where <pattern> | where <field> <op> <val>" };
      }

      var field = args[0];
      var op = args[1];
      var val = args[2];
      var numRhs = parseNumber(val);
      var matchRx = (op === "~=" || op === "match") ? luaPatternToRegExp(val) : null;

      if (!matchRx && op !== "==" && op !== "=" && op !== "eq" &&
          op !== "!=" && op !== "ne" && op !== ">" && op !== "gt" &&
          op !== ">=" && op !== "ge" && op !== "<" && op !== "lt" &&
          op !== "<=" && op !== "le") {
        return { error: "wisp: where: unknown operator '" + op + "'" };
      }

      var outRows = [];
      for (var idx = 0; idx < input.length; idx++) {
        var rec = input[idx];
        var lhs = isPlainRecord(rec) ? rec[field] : undefined;
        if (lhs === undefined || lhs === null) continue;
        var ok = false;
        if (matchRx) {
          ok = matchRx.test(scalarString(lhs));
        } else {
          var numLhs = parseNumber(lhs);
          var l = numLhs !== null && numRhs !== null ? numLhs : scalarString(lhs);
          var r = numLhs !== null && numRhs !== null ? numRhs : String(val);
          if (op === "==" || op === "=" || op === "eq") ok = l === r;
          else if (op === "!=" || op === "ne") ok = l !== r;
          else if (op === ">" || op === "gt") ok = l > r;
          else if (op === ">=" || op === "ge") ok = l >= r;
          else if (op === "<" || op === "lt") ok = l < r;
          else if (op === "<=" || op === "le") ok = l <= r;
        }
        if (ok) outRows.push(rec);
      }
      return { value: outRows };
    }

    if (cmd === "sort_by") {
      if (!Array.isArray(input)) return { value: [] };
      var sortField = args[0];
      var desc = args[1] === "desc" || args[1] === "-r";
      var copy = input.slice();
      copy.sort(function (a, b) {
        var va = isPlainRecord(a) ? a[sortField] : a;
        var vb = isPlainRecord(b) ? b[sortField] : b;
        if (va === vb) return 0;
        if (va === undefined || va === null) return 1;
        if (vb === undefined || vb === null) return -1;
        var cmp;
        if (typeof va === "number" && typeof vb === "number") {
          cmp = va < vb ? -1 : va > vb ? 1 : 0;
        } else {
          var sa = scalarString(va);
          var sb = scalarString(vb);
          cmp = sa < sb ? -1 : sa > sb ? 1 : 0;
        }
        return desc ? -cmp : cmp;
      });
      return { value: copy };
    }

    if (cmd === "cols") {
      if (!Array.isArray(input)) return { value: [] };
      var projected = [];
      for (var r = 0; r < input.length; r++) {
        if (!isPlainRecord(input[r])) continue;
        var recOut = {};
        for (var c = 0; c < args.length; c++) {
          var colName = args[c];
          if (input[r][colName] !== undefined) {
            recOut[colName] = input[r][colName];
          }
        }
        projected.push(recOut);
      }
      return { value: projected };
    }

    if (cmd === "take") {
      if (!Array.isArray(input)) return { value: [] };
      var nTake = args.length > 0 ? parseNumber(args[0]) : 10;
      if (nTake === null) nTake = 10;
      return { value: input.slice(0, Math.max(0, Math.floor(nTake))) };
    }

    if (cmd === "skip") {
      if (!Array.isArray(input)) return { value: [] };
      var nSkip = args.length > 0 ? parseNumber(args[0]) : 1;
      if (nSkip === null) nSkip = 1;
      return { value: input.slice(Math.max(0, Math.floor(nSkip))) };
    }

    if (cmd === "count") {
      if (Array.isArray(input)) return { value: input.length };
      if (isPlainRecord(input)) return { value: Object.keys(input).length };
      return { value: !hasInput || input === null || input === undefined ? 0 : 1 };
    }

    if (cmd === "lines") {
      if (Array.isArray(input)) return { value: input };
      if (!hasInput || input === null || input === undefined) return { value: [] };
      return { value: toLinesArray(String(input)) };
    }

    if (cmd === "to_json") {
      if (!hasInput || input === undefined) return { value: "null" };
      try {
        return { value: JSON.stringify(input) };
      } catch (err) {
        return { error: "wisp: to_json: " + err.message };
      }
    }

    if (cmd === "from_json") {
      var rawJson;
      if (hasInput && Array.isArray(input)) rawJson = input.join("\n");
      else if (hasInput && typeof input === "string") rawJson = input;
      else if (args.length > 0) rawJson = args[0];
      else return { value: null };
      if (rawJson.trim() === "") return { value: null };
      try {
        return { value: JSON.parse(rawJson) };
      } catch (err) {
        return { error: "wisp: from_json: " + err.message };
      }
    }

    if (cmd === "from_csv") {
      var rawLines;
      if (Array.isArray(input)) rawLines = input;
      else if (typeof input === "string") rawLines = toLinesArray(input);
      else return { value: [] };
      return { value: parseCsvRows(rawLines, args[0]) };
    }

    return { error: "wisp: " + cmd + ": unsupported prelude call" };
  }

  function runBuiltinStage(cmd, args) {
    if (cmd === "echo") {
      var newline = true;
      var processEscapes = false;
      var start = 0;
      while (start < args.length && args[start].length >= 2 && args[start][0] === "-") {
        var flag = args[start];
        var valid = true;
        var hasN = false;
        var hasE = false;
        for (var k = 1; k < flag.length; k++) {
          if (flag[k] === "n") hasN = true;
          else if (flag[k] === "e") hasE = true;
          else { valid = false; break; }
        }
        if (!valid) break;
        if (hasN) newline = false;
        if (hasE) processEscapes = true;
        start += 1;
      }
      var joined = args.slice(start).join(" ");
      if (processEscapes) {
        joined = joined
          .replace(/\\\\/g, "\u0000")
          .replace(/\\n/g, "\n")
          .replace(/\\t/g, "\t")
          .replace(/\u0000/g, "\\");
      }
      return { text: newline ? joined + "\n" : joined, status: 0 };
    }

    if (cmd === "printf") {
      return { text: formatPrintf(args), status: 0 };
    }

    if (cmd === "pwd") {
      return { text: "/home/hina/wisp\n", status: 0 };
    }

    if (cmd === "uname") {
      var opt = args[0] || "-s";
      if (opt === "-a") return { text: "Linux wisp-demo 6.12.0 x86_64 GNU/Linux\n", status: 0 };
      if (opt === "-m") return { text: "x86_64\n", status: 0 };
      if (opt === "-r") return { text: "6.12.0\n", status: 0 };
      return { text: "Linux\n", status: 0 };
    }

    if (cmd === "whoami") {
      return { text: "hina\n", status: 0 };
    }

    if (cmd === "type") {
      if (args.length === 0) {
        return { error: "wisp: type: usage: type <command>", status: 1 };
      }
      var target = args[0];
      if (BUILTIN_NAMES.indexOf(target) !== -1) {
        return { text: target + " is a shell builtin\n", status: 0 };
      }
      if (PRELUDE_NAMES.indexOf(target) !== -1) {
        return { text: target + " is a Lua function\n", status: 0 };
      }
      if (EXTERNAL_NAMES.indexOf(target) !== -1) {
        return { text: target + " is /usr/bin/" + target + "\n", status: 0 };
      }
      return { error: "wisp: type: " + target + ": not found", status: 1 };
    }

    if (cmd === "history") {
      var limit = args.length > 0 ? parseInt(args[0], 10) : history.length;
      var begin = !Number.isNaN(limit) && limit > 0 && limit < history.length ? history.length - limit : 0;
      var out = [];
      for (var i = begin; i < history.length; i++) {
        var num = String(i + 1);
        var padded = num.length < 4 ? " ".repeat(4 - num.length) + num : num;
        out.push(padded + "  " + history[i]);
      }
      return { text: out.length > 0 ? out.join("\n") + "\n" : "", status: 0 };
    }

    if (cmd === "clear") {
      return { clear: true, status: 0 };
    }

    if (cmd === "help") {
      var helpText = [
        "wisp " + WISP_VERSION + " browser preview",
        "",
        "Structured pipelines (in-process, 0 forks):",
        "  files [-a]                  list repo files as records",
        "  procs                       list running processes as records",
        "  where <f> <op> <v>          filter (== != > >= < <= gt ge lt le ~=)",
        "  sort_by <field> [desc]      sort records",
        "  cols <f1> [f2 ...]          select columns",
        "  take [n] / skip [n]         slice records",
        "  count / lines               count items or split lines",
        "  from_json / to_json         JSON conversion",
        "  from_csv [delim]            CSV to records",
        "",
        "Builtins & boundary demos:",
        "  echo, printf, pwd, uname, whoami, type, history, clear, help",
        "  wc [-l|-c|-w], grep [-i|-v|-c|-n] <pat>, head [-n N]",
        "",
        "Lua sigil mode:",
        "  :<expr>                     e.g. :1 + 2 * 20, :wisp.version, :string.upper(\"hi\")"
      ].join("\n") + "\n";
      return { text: helpText, status: 0 };
    }

    return { error: "wisp: " + cmd + ": command not found", status: 127 };
  }

  function runExternalStage(cmd, args, rawText) {
    var text = rawText || "";

    if (cmd === "wc") {
      var modeL = false;
      var modeW = false;
      var modeC = false;
      for (var i = 0; i < args.length; i++) {
        if (args[i].startsWith("-") && args[i].length > 1) {
          for (var k = 1; k < args[i].length; k++) {
            if (args[i][k] === "l") modeL = true;
            else if (args[i][k] === "w") modeW = true;
            else if (args[i][k] === "c") modeC = true;
            else return { error: "wc: invalid option -- '" + args[i][k] + "'", status: 1 };
          }
        }
      }
      var lineCount = 0;
      for (var idx = 0; idx < text.length; idx++) {
        if (text[idx] === "\n") lineCount += 1;
      }
      var trimmed = text.trim();
      var wordCount = trimmed === "" ? 0 : trimmed.split(/\s+/).length;
      var byteCount = typeof TextEncoder !== "undefined"
        ? new TextEncoder().encode(text).length
        : text.length;

      var selected = [];
      if (modeL) selected.push(String(lineCount));
      if (modeW) selected.push(String(wordCount));
      if (modeC) selected.push(String(byteCount));
      if (selected.length === 0) {
        selected = [String(lineCount), String(wordCount), String(byteCount)];
      }
      return { text: selected.join(" ") + "\n", status: 0 };
    }

    if (cmd === "grep") {
      var icase = false;
      var invert = false;
      var countOnly = false;
      var showNums = false;
      var pat = null;
      for (var g = 0; g < args.length; g++) {
        var a = args[g];
        if (pat === null && a === "--") {
          if (g + 1 < args.length) pat = args[++g];
        } else if (pat === null && a.startsWith("-") && a.length > 1) {
          for (var m = 1; m < a.length; m++) {
            if (a[m] === "i") icase = true;
            else if (a[m] === "v") invert = true;
            else if (a[m] === "c") countOnly = true;
            else if (a[m] === "n") showNums = true;
            else return { error: "grep: invalid option -- '" + a[m] + "'", status: 2 };
          }
        } else if (pat === null) {
          pat = a;
        }
      }
      if (pat === null) {
        return { error: "usage: grep [-ivcn] <pattern>", status: 2 };
      }
      var rx;
      try {
        rx = new RegExp(pat, icase ? "i" : "");
      } catch (_e) {
        rx = new RegExp(pat.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"), icase ? "i" : "");
      }
      var inputLines = toLinesArray(text);
      var matches = [];
      for (var l = 0; l < inputLines.length; l++) {
        var hit = rx.test(inputLines[l]);
        if (invert) hit = !hit;
        if (hit) {
          matches.push(showNums ? String(l + 1) + ":" + inputLines[l] : inputLines[l]);
        }
      }
      if (countOnly) {
        return { text: String(matches.length) + "\n", status: matches.length > 0 ? 0 : 1 };
      }
      return {
        text: matches.length > 0 ? matches.join("\n") + "\n" : "",
        status: matches.length > 0 ? 0 : 1
      };
    }

    if (cmd === "head") {
      var n = 10;
      for (var h = 0; h < args.length; h++) {
        if (args[h] === "-n" && h + 1 < args.length) {
          n = parseInt(args[++h], 10);
        } else if (/^-\d+$/.test(args[h])) {
          n = parseInt(args[h].slice(1), 10);
        } else if (/^-n\d+$/.test(args[h])) {
          n = parseInt(args[h].slice(2), 10);
        }
      }
      if (Number.isNaN(n) || n < 0) n = 10;
      var lines = toLinesArray(text);
      var sliced = lines.slice(0, n);
      return { text: sliced.length > 0 ? sliced.join("\n") + "\n" : "", status: 0 };
    }

    if (cmd === "cat") {
      return { text: text, status: 0 };
    }

    if (cmd === "ls") {
      var showHidden = args.indexOf("-a") !== -1 || args.indexOf("-la") !== -1 || args.indexOf("-al") !== -1;
      var names = [];
      for (var f = 0; f < VIRTUAL_FILES.length; f++) {
        if (!showHidden && VIRTUAL_FILES[f].hidden) continue;
        names.push(VIRTUAL_FILES[f].name);
      }
      return { text: names.join("\n") + "\n", status: 0 };
    }

    return {
      text: "browser preview: external command '" + cmd + "' requires a local terminal (try nix run github:Hinikaa/wisp)\n",
      status: 0
    };
  }

  function editDistanceBounded(a, b, cutoff) {
    var m = a.length;
    var n = b.length;
    if (Math.abs(m - n) >= cutoff) return cutoff;
    var prev2 = new Array(n + 1);
    var prev = new Array(n + 1);
    var curr = new Array(n + 1);
    for (var j = 0; j <= n; j++) prev[j] = j;

    for (var i = 1; i <= m; i++) {
      curr[0] = i;
      var rowMin = curr[0];
      for (var k = 1; k <= n; k++) {
        var cost = a[i - 1] === b[k - 1] ? 0 : 1;
        var v = Math.min(prev[k] + 1, curr[k - 1] + 1, prev[k - 1] + cost);
        if (i > 1 && k > 1 && a[i - 1] === b[k - 2] && a[i - 2] === b[k - 1]) {
          v = Math.min(v, prev2[k - 2] + 1);
        }
        curr[k] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin >= cutoff) return cutoff;
      var tmp = prev2;
      prev2 = prev;
      prev = curr;
      curr = tmp;
    }
    return prev[n];
  }

  function findSimilarCommand(name, threshold) {
    var freq = Object.create(null);
    for (var h = 0; h < history.length; h++) {
      var line = history[h].trim();
      if (!line || line[0] === ":") continue;
      var first = line.split(/[\s|;&]+/)[0];
      if (first) freq[first] = (freq[first] || 0) + 1;
    }

    var best = "";
    var bestDist = threshold + 1;
    var bestFreq = -1;
    var bestNative = false;

    function consider(candidate, isNative) {
      if (candidate === name) return;
      var dist = editDistanceBounded(name, candidate, bestDist + 1);
      if (dist > threshold) return;
      var f = freq[candidate] || 0;
      var better = (dist < bestDist) ||
        (dist === bestDist && f > bestFreq) ||
        (dist === bestDist && f === bestFreq && isNative && !bestNative);
      if (better) {
        bestDist = dist;
        bestFreq = f;
        bestNative = isNative;
        best = candidate;
      }
    }

    var i;
    for (i = 0; i < BUILTIN_NAMES.length; i++) consider(BUILTIN_NAMES[i], true);
    for (i = 0; i < PRELUDE_NAMES.length; i++) consider(PRELUDE_NAMES[i], true);
    for (i = 0; i < EXTERNAL_NAMES.length; i++) consider(EXTERNAL_NAMES[i], false);

    return bestDist <= threshold ? best : "";
  }

  function resolveKind(cmd) {
    if (BUILTIN_NAMES.indexOf(cmd) !== -1) return "builtin";
    if (PRELUDE_NAMES.indexOf(cmd) !== -1) return "prelude";
    if (EXTERNAL_NAMES.indexOf(cmd) !== -1) return "external";
    return null;
  }

  function formatLuaValue(v) {
    if (v === null || v === undefined) return "nil";
    if (typeof v === "boolean") return v ? "true" : "false";
    if (typeof v === "number") {
      if (Number.isNaN(v)) return "nan";
      if (v === Infinity) return "inf";
      if (v === -Infinity) return "-inf";
      return String(v);
    }
    return String(v);
  }

  function luaModulo(a, b) {
    return a - Math.floor(a / b) * b;
  }

  function tokenizeLuaExpr(src) {
    var tokens = [];
    var i = 0;
    while (i < src.length) {
      var ch = src[i];
      if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
        i += 1;
        continue;
      }
      if ((ch >= "0" && ch <= "9") || (ch === "." && i + 1 < src.length && src[i + 1] >= "0" && src[i + 1] <= "9")) {
        var numSlice = src.slice(i);
        var m = numSlice.match(/^(?:0[xX][0-9a-fA-F]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/);
        if (!m) return { syntaxError: "malformed number" };
        tokens.push({ type: "number", value: Number(m[0]) });
        i += m[0].length;
        continue;
      }
      if (ch === "\"" || ch === "'") {
        var quote = ch;
        i += 1;
        var str = "";
        while (i < src.length && src[i] !== quote) {
          if (src[i] === "\\" && i + 1 < src.length) {
            var esc = src[i + 1];
            if (esc === "n") str += "\n";
            else if (esc === "t") str += "\t";
            else if (esc === "r") str += "\r";
            else str += esc;
            i += 2;
          } else {
            str += src[i];
            i += 1;
          }
        }
        if (i >= src.length) return { syntaxError: "unfinished string" };
        i += 1;
        tokens.push({ type: "string", value: str });
        continue;
      }
      if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
        var idMatch = src.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*/);
        tokens.push({ type: "ident", value: idMatch[0] });
        i += idMatch[0].length;
        continue;
      }
      if (src.slice(i, i + 2) === ".." || src.slice(i, i + 2) === "//") {
        tokens.push({ type: "op", value: src.slice(i, i + 2) });
        i += 2;
        continue;
      }
      if ("+-*/%^#(),".indexOf(ch) !== -1) {
        tokens.push({ type: "op", value: ch });
        i += 1;
        continue;
      }
      return { unsupported: true };
    }
    return { tokens: tokens };
  }

  function evaluateLuaSigil(body) {
    var trimmed = body.trim();
    if (trimmed === "") {
      return { kind: "text", text: "", meta: "lua vm / in-process", status: 0 };
    }

    var previewHint =
      "browser preview supports arithmetic, string.upper/lower/len, wisp.version/status, and print().\n" +
      "For full Lua 5.4 scripting, run: nix run github:Hinikaa/wisp  or  curl -fsSL https://raw.githubusercontent.com/Hinikaa/wisp/master/install.sh | sh";

    var lexed = tokenizeLuaExpr(trimmed);
    if (lexed.unsupported) {
      return { kind: "text", text: previewHint, meta: "lua vm / in-process", status: 0 };
    }
    if (lexed.syntaxError) {
      return { kind: "error", text: "wisp: lua: " + lexed.syntaxError, meta: "lua vm / in-process", status: 1 };
    }

    var tokens = lexed.tokens;
    var pos = 0;

    function peek() {
      return pos < tokens.length ? tokens[pos] : null;
    }

    function consume() {
      return tokens[pos++];
    }

    function makeError(kind, msg) {
      return { kind: kind, message: msg };
    }

    function callBuiltinLuaFn(name, args) {
      if (name === "string.upper") {
        if (args.length < 1) throw makeError("syntax", "bad argument #1 to 'string.upper'");
        return String(args[0]).toUpperCase();
      }
      if (name === "string.lower") {
        if (args.length < 1) throw makeError("syntax", "bad argument #1 to 'string.lower'");
        return String(args[0]).toLowerCase();
      }
      if (name === "string.len") {
        if (args.length < 1) throw makeError("syntax", "bad argument #1 to 'string.len'");
        return String(args[0]).length;
      }
      if (name === "tostring") {
        return args.length < 1 ? "nil" : formatLuaValue(args[0]);
      }
      if (name === "tonumber") {
        if (args.length < 1) return null;
        var n = parseNumber(args[0]);
        return n === null ? null : n;
      }
      if (name === "math.floor") return Math.floor(Number(args[0]));
      if (name === "math.ceil") return Math.ceil(Number(args[0]));
      if (name === "math.abs") return Math.abs(Number(args[0]));
      if (name === "math.sqrt") return Math.sqrt(Number(args[0]));
      if (name === "math.min") return Math.min.apply(null, args.map(Number));
      if (name === "math.max") return Math.max.apply(null, args.map(Number));
      throw makeError("unsupported", "unsupported function");
    }

    function parsePrimary() {
      var t = peek();
      if (!t) throw makeError("syntax", "unexpected end of expression");
      if (t.type === "number" || t.type === "string") {
        consume();
        return t.value;
      }
      if (t.type === "op" && t.value === "(") {
        consume();
        var inner = parseConcat();
        var close = peek();
        if (!close || close.type !== "op" || close.value !== ")") {
          throw makeError("syntax", "expected ')'");
        }
        consume();
        return inner;
      }
      if (t.type === "ident") {
        consume();
        var next = peek();
        if (next && next.type === "op" && next.value === "(") {
          consume();
          var args = [];
          if (peek() && !(peek().type === "op" && peek().value === ")")) {
            while (true) {
              args.push(parseConcat());
              var sep = peek();
              if (sep && sep.type === "op" && sep.value === ",") {
                consume();
              } else {
                break;
              }
            }
          }
          var endParen = peek();
          if (!endParen || endParen.type !== "op" || endParen.value !== ")") {
            throw makeError("syntax", "expected ')'");
          }
          consume();
          return callBuiltinLuaFn(t.value, args);
        }
        if (t.value === "wisp.version") return WISP_VERSION;
        if (t.value === "wisp.status") return lastStatus;
        if (t.value === "math.pi") return Math.PI;
        if (t.value === "math.huge") return Infinity;
        if (t.value === "true") return true;
        if (t.value === "false") return false;
        if (t.value === "nil") return null;
        throw makeError("unsupported", "unsupported identifier");
      }
      throw makeError("syntax", "unexpected symbol near '" + t.value + "'");
    }

    function parsePow() {
      var base = parsePrimary();
      var t = peek();
      if (t && t.type === "op" && t.value === "^") {
        consume();
        var exp = parseUnary();
        return Math.pow(Number(base), Number(exp));
      }
      return base;
    }

    function parseUnary() {
      var t = peek();
      if (t && t.type === "op" && (t.value === "-" || t.value === "+" || t.value === "#")) {
        consume();
        var val = parseUnary();
        if (t.value === "-") return -Number(val);
        if (t.value === "+") return +Number(val);
        if (typeof val === "string") return val.length;
        throw makeError("syntax", "attempt to get length of non-string");
      }
      return parsePow();
    }

    function parseMul() {
      var left = parseUnary();
      while (peek() && peek().type === "op" &&
             (peek().value === "*" || peek().value === "/" || peek().value === "//" || peek().value === "%")) {
        var op = consume().value;
        var right = parseUnary();
        var a = Number(left);
        var b = Number(right);
        if (Number.isNaN(a) || Number.isNaN(b)) {
          throw makeError("syntax", "attempt to perform arithmetic on a non-number value");
        }
        if (op === "*") left = a * b;
        else if (op === "/") left = a / b;
        else if (op === "//") left = Math.floor(a / b);
        else left = luaModulo(a, b);
      }
      return left;
    }

    function parseAdd() {
      var left = parseMul();
      while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
        var op = consume().value;
        var right = parseMul();
        var a = Number(left);
        var b = Number(right);
        if (Number.isNaN(a) || Number.isNaN(b)) {
          throw makeError("syntax", "attempt to perform arithmetic on a non-number value");
        }
        left = op === "+" ? a + b : a - b;
      }
      return left;
    }

    function parseConcat() {
      var left = parseAdd();
      var t = peek();
      if (t && t.type === "op" && t.value === "..") {
        consume();
        var right = parseConcat();
        return formatLuaValue(left) + formatLuaValue(right);
      }
      return left;
    }

    try {
      if (tokens.length > 0 && tokens[0].type === "ident" && tokens[0].value === "print") {
        consume();
        var printed = [];
        if (peek() && peek().type === "op" && peek().value === "(") {
          consume();
          if (peek() && !(peek().type === "op" && peek().value === ")")) {
            while (true) {
              printed.push(formatLuaValue(parseConcat()));
              if (peek() && peek().type === "op" && peek().value === ",") consume();
              else break;
            }
          }
          if (!peek() || peek().type !== "op" || peek().value !== ")") {
            throw makeError("syntax", "expected ')'");
          }
          consume();
        } else if (peek() && peek().type === "string") {
          printed.push(formatLuaValue(consume().value));
        } else {
          throw makeError("unsupported", "unsupported print syntax");
        }
        if (peek()) throw makeError("unsupported", "multiple statements");
        return { kind: "text", text: printed.join("\t"), meta: "lua vm / in-process", status: 0 };
      }

      var result = parseConcat();
      if (peek()) {
        throw makeError("unsupported", "trailing tokens");
      }
      return { kind: "text", text: formatLuaValue(result), meta: "lua vm / in-process", status: 0 };
    } catch (err) {
      if (err && err.kind === "unsupported") {
        return { kind: "text", text: previewHint, meta: "lua vm / in-process", status: 0 };
      }
      var msg = err && err.message ? err.message : "syntax error";
      return { kind: "error", text: "wisp: lua: " + msg, meta: "lua vm / in-process", status: 1 };
    }
  }

  function execute(line) {
    var trimmed = String(line == null ? "" : line).trim();
    if (trimmed === "") {
      return { kind: "text", text: "", meta: "" };
    }

    if (history.length === 0 || history[history.length - 1] !== trimmed) {
      history.push(trimmed);
    }

    if (trimmed[0] === ":") {
      var luaRes = evaluateLuaSigil(trimmed.slice(1));
      lastStatus = luaRes.status;
      return { kind: luaRes.kind, text: luaRes.text, meta: luaRes.meta };
    }

    var parsed = tokenizePipeline(trimmed);
    if (parsed.error) {
      lastStatus = 1;
      return { kind: "error", text: parsed.error, meta: "" };
    }

    var stages = parsed.stages;
    for (var check = 0; check < stages.length; check++) {
      var cmdName = stages[check][0];
      if (!resolveKind(cmdName)) {
        var hintCmd = findSimilarCommand(cmdName, 3);
        var msg = "wisp: " + cmdName + ": command not found" +
          (hintCmd ? " (did you mean '" + hintCmd + "'?)" : "");
        lastStatus = 127;
        return { kind: "error", text: msg, meta: "" };
      }
    }

    var forks = 0;
    var crossedBoundary = false;
    var carryKind = "none"; // "none" | "value" | "text"
    var carryValue = null;
    var carryText = "";
    var stageStatus = 0;

    for (var s = 0; s < stages.length; s++) {
      var argv = stages[s];
      var cmd = argv[0];
      var args = argv.slice(1);
      var kind = resolveKind(cmd);

      if (kind === "prelude") {
        var preludeInput = null;
        var hasInput = false;
        if (carryKind === "value") {
          preludeInput = carryValue;
          hasInput = true;
        } else if (carryKind === "text") {
          preludeInput = toLinesArray(carryText);
          hasInput = true;
        }
        var pRes = runPreludeStage(cmd, args, preludeInput, hasInput);
        if (pRes.error) {
          lastStatus = 1;
          return { kind: "error", text: pRes.error, meta: "in-process / 0 forks" };
        }
        carryKind = "value";
        carryValue = pRes.value;
        carryText = "";
        stageStatus = 0;
      } else if (kind === "builtin") {
        var bRes = runBuiltinStage(cmd, args);
        if (bRes.clear) {
          lastStatus = 0;
          return { kind: "clear", text: "", meta: "" };
        }
        if (bRes.error) {
          lastStatus = bRes.status || 1;
          return { kind: "error", text: bRes.error, meta: "in-process / 0 forks" };
        }
        carryKind = "text";
        carryText = bRes.text;
        carryValue = null;
        stageStatus = bRes.status || 0;
      } else {
        forks += 1;
        var extInput = "";
        if (carryKind === "value") {
          extInput = renderValue(carryValue, false);
          crossedBoundary = true;
        } else if (carryKind === "text") {
          extInput = carryText;
        }
        var eRes = runExternalStage(cmd, args, extInput);
        if (eRes.error) {
          lastStatus = eRes.status || 1;
          return { kind: "error", text: eRes.error, meta: "" };
        }
        carryKind = "text";
        carryText = eRes.text;
        carryValue = null;
        stageStatus = eRes.status || 0;
      }
    }

    lastStatus = stageStatus;

    var meta;
    if (forks === 0) {
      meta = "in-process / 0 forks";
    } else if (crossedBoundary) {
      meta = forks + (forks === 1 ? " fork" : " forks") + " / key=value boundary";
    } else {
      meta = forks + (forks === 1 ? " fork" : " forks");
    }

    if (carryKind === "value") {
      if (isRecordList(carryValue)) {
        return {
          kind: "table",
          text: stripTrailingNewline(renderValue(carryValue, true)),
          meta: meta
        };
      }
      return {
        kind: "text",
        text: stripTrailingNewline(renderValue(carryValue, true)),
        meta: meta
      };
    }

    return {
      kind: "text",
      text: stripTrailingNewline(carryText),
      meta: meta
    };
  }

  function longestCommonPrefix(list) {
    if (list.length === 0) return "";
    var prefix = list[0];
    for (var i = 1; i < list.length; i++) {
      var j = 0;
      while (j < prefix.length && j < list[i].length && prefix[j] === list[i][j]) {
        j += 1;
      }
      prefix = prefix.slice(0, j);
      if (prefix === "") break;
    }
    return prefix;
  }

  function isCommandPosition(s, tokStart) {
    var j = tokStart;
    while (j > 0 && (s[j - 1] === " " || s[j - 1] === "\t")) j -= 1;
    if (j === 0) return true;
    var ch = s[j - 1];
    if (ch === "|" || ch === ";" || ch === "&") return true;
    return false;
  }

  function complete(buf) {
    var s = String(buf == null ? "" : buf);

    if (s.startsWith(":")) {
      var body = s.slice(1);
      if (body === "") return { completed: s, candidates: [] };
      var luaSymbols = [
        "math.abs", "math.ceil", "math.floor", "math.max", "math.min", "math.pi", "math.sqrt",
        "print", "string.len", "string.lower", "string.upper", "tonumber", "tostring",
        "wisp.status", "wisp.version"
      ];
      var luaMatches = [];
      for (var l = 0; l < luaSymbols.length; l++) {
        if (luaSymbols[l].indexOf(body) === 0) luaMatches.push(luaSymbols[l]);
      }
      if (luaMatches.length === 0) return { completed: s, candidates: [] };
      return {
        completed: ":" + longestCommonPrefix(luaMatches),
        candidates: luaMatches
      };
    }

    var tokStart = s.length;
    while (tokStart > 0) {
      var c = s[tokStart - 1];
      if (c === " " || c === "\t" || c === "|" || c === ";" || c === "&") break;
      tokStart -= 1;
    }

    var cmdPos = isCommandPosition(s, tokStart);
    var prefix = s.slice(tokStart);
    var before = s.slice(0, tokStart);

    if (prefix === "" && cmdPos) {
      return { completed: s, candidates: [] };
    }

    var candidates = [];
    var seen = Object.create(null);

    if (cmdPos) {
      var allCmds = BUILTIN_NAMES.concat(PRELUDE_NAMES, EXTERNAL_NAMES).sort();
      for (var i = 0; i < allCmds.length; i++) {
        var name = allCmds[i];
        if (!seen[name] && name.indexOf(prefix) === 0) {
          seen[name] = true;
          candidates.push(name);
        }
      }
    } else {
      for (var f = 0; f < VIRTUAL_FILES.length; f++) {
        var file = VIRTUAL_FILES[f];
        if (file.hidden && prefix[0] !== ".") continue;
        if (file.name.indexOf(prefix) === 0) {
          candidates.push(file.name);
        }
      }
    }

    if (candidates.length === 0) {
      return { completed: s, candidates: [] };
    }

    return {
      completed: before + longestCommonPrefix(candidates),
      candidates: candidates
    };
  }

  function hint(buf) {
    if (!buf) return "";
    var s = String(buf);
    for (var i = history.length - 1; i >= 0; i--) {
      var entry = history[i];
      if (entry.length > s.length && entry.slice(0, s.length) === s) {
        return entry.slice(s.length);
      }
    }
    return "";
  }

  var WispREPL = {
    presets: PRESETS,
    history: history,
    execute: execute,
    complete: complete,
    hint: hint
  };

  if (typeof window !== "undefined") window.WispREPL = WispREPL;
  if (typeof module !== "undefined" && module.exports) module.exports = WispREPL;
})();
