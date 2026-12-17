# Vocab Master Agent Bridge

Ένας AI agent (Claude, Gemini, ChatGPT/Codex, Cursor, οποιοσδήποτε μιλά MCP ή HTTP) φτιάχνει worksheets **με την εφαρμογή**:

- **Ο agent γράφει** τα στοιχεία των λέξεων (collocation, emoji, οικογένειες λέξεων) και όλες τις ασκήσεις.
- **Η εφαρμογή** του δίνει ακριβώς τις οδηγίες που δίνει στο δικό της AI. Ελέγχει ό,τι γράψει με τους ίδιους κανόνες (λεξιλόγιο της ενότητας, ισορροπία απαντήσεων, μορφή ασκήσεων, emoji) και του ζητά διορθώσεις. Μετά το αποθηκεύει, το βάζει στη Βιβλιοθήκη και το βγάζει σε PDF/Word.
- Δεν χρειάζεται κλειδί DeepSeek/Gemini και δεν πληρώνεται καμία κλήση API: το περιεχόμενο το γράφει ο agent.

## Εκκίνηση
- `npm run bridge` ξεκινά τη γέφυρα στο http://127.0.0.1:8780. Ξεκινά και μόνη της με το `npm start` (web).
- Ένας agent με MCP stdio την ξεκινά μόνος του (δες παρακάτω).
- Τα φύλλα μπαίνουν στη **Βιβλιοθήκη** της εφαρμογής (desktop ή web) λίγα δευτερόλεπτα αφού τελειώσουν, όσο η εφαρμογή είναι ανοιχτή και η γέφυρα τρέχει.

## Σύνδεση ενός agent
**MCP stdio** (Claude Desktop / Claude Code, Gemini CLI, Codex, Cursor κ.ά.):
```json
{ "mcpServers": { "vocab-master": { "command": "node", "args": ["C:/Users/<εσύ>/Λήψεις/Vocab Master/bridge/mcp.mjs"] } } }
```
- Claude Code: `claude mcp add vocab-master -- node "C:/…/Vocab Master/bridge/mcp.mjs"`.
- Codex (`~/.codex/config.toml`): `[mcp_servers.vocab-master]`, `command = "node"`, `args = ["C:/…/bridge/mcp.mjs"]`.

**MCP over HTTP**: `http://127.0.0.1:8780/mcp`, για όσους δέχονται URL (π.χ. Gemini CLI `"httpUrl"`). Πρέπει να τρέχει `npm run bridge`.

**Απλό HTTP / function calling**: `POST http://127.0.0.1:8780/agent/api/<tool>` με JSON. Η περιγραφή OpenAPI είναι στο `/agent/openapi.json`.

**Αν ο agent δεν βλέπει τον κανόνα**: πες του «Διάβασε το http://127.0.0.1:8780/agent/guide.md» ή «κάλεσε get_guide».

## Τι να του ζητάς
> «Φτιάξε μου worksheets για το Primary Path 2, Unit 4, B Senior, με Dictation και Lingo Launcher. Βγάλ' τα σε PDF.»

Ο agent ακολουθεί αυτή τη ροή:
1. `list_unit_words`
2. `create_worksheet`. Απαντά σε κάθε γύρο με `submit_answer`: πρώτα τα στοιχεία των λέξεων, μετά το φύλλο, μετά όποιες διορθώσεις ζητήσει η εφαρμογή.
3. `get_worksheet`, για έλεγχο του αποτελέσματος.
4. `remake_line` / `fix_issues` / `edit_worksheet`, αν χρειάζεται.
5. `export_worksheet` (pdf/docx/html). Τα αρχεία πάνε στα Έγγραφα → Vocab Master Agent.

## Εργαλεία
| Εργαλείο | Τι κάνει |
|---|---|
| `get_guide` | Ο οδηγός για τον agent (ροή, τάξεις, κανόνες) |
| `list_books`, `list_unit_words`, `list_classes`, `list_exercise_types` | Βιβλία, λέξεις ενότητας, τάξεις A–E Senior, τύποι ασκήσεων ανά τάξη |
| `create_worksheet` | Νέα ενότητα (Lingo Launcher και/ή Dictation + answer key). Επιστρέφει job |
| `submit_answer`, `get_job`, `cancel_job` | Απάντηση στους γύρους ενός job |
| `list_worksheets`, `get_worksheet`, `edit_worksheet` | Αποθηκευμένα φύλλα, ανάγνωση και αλλαγή |
| `remake_line`, `fix_issues` | Ξαναγράφει μία γραμμή, ή τις γραμμές με πρόβλημα (jobs) |
| `export_worksheet` | PDF (A4, μέσω Edge/Chrome), Word ή HTML |
| `send_to_app` | Ξαναστέλνει το φύλλο στη Βιβλιοθήκη |

## Ασφάλεια και όρια
- Ακούει μόνο στο 127.0.0.1. Αρνείται ιστοσελίδες (Origin) και ξένα Host. Μόνο οι σελίδες της ίδιας της εφαρμογής διαβάζουν τα φύλλα που περιμένουν να μπουν στη Βιβλιοθήκη.
- Agents που τρέχουν **στο cloud** (π.χ. web εκδόσεις) δεν φτάνουν στο 127.0.0.1. Χρειάζονται έναν agent που τρέχει σε αυτόν τον υπολογιστή. Μην ανοίγεις τη θύρα στο internet.
- Τα jobs ζουν 3 ώρες και μόνο στη διεργασία που τα ξεκίνησε. Τα φύλλα μένουν στον δίσκο, στο `%LOCALAPPDATA%\Vocab Master Agent Bridge` (`VM_BRIDGE_DIR` για άλλο φάκελο, `VM_BRIDGE_EXPORTS` για τα αρχεία, `VM_BRIDGE_PORT` για άλλη θύρα).
- Αν ο agent ξαναστείλει ένα φύλλο που έχεις ήδη αλλάξει στην εφαρμογή, η δική του έκδοση αντικαθιστά τη δική σου.
- Το PDF βγαίνει από την ίδια σελίδα εκτύπωσης με το «Print» της εφαρμογής. Η μέτρηση σελίδων του Step 4 (Auto/1–20 σελίδες) γίνεται μόνο μέσα στην εφαρμογή.
