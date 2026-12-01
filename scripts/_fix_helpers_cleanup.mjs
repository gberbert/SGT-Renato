import { readFileSync, writeFileSync } from 'fs';

const filePath = 'src/components/PlanejamentoCicloHelpers.jsx';
let content = readFileSync(filePath, 'utf8');

// Find the duplicate orphaned groups.map block that uses allTickets={filteredTickets}
// It appears after the proper WorkflowTab closing brace
const orphan = '\n      {groups.map(g => (\n        <WorkflowStatusSection\n          key={g.statusName}\n          statusName={g.statusName}\n          tickets={g.tickets}\n          onTicketClick={onTicketClick}\n          dateField={dateField}\n          showEstimativa={showEstimativa}\n          allTickets={filteredTickets}\n          showIaMode={iaMode}\n        />\n      ))}\n    </div>\n  );\n}';

const idx = content.indexOf(orphan);
if (idx === -1) {
  console.log('Orphan block not found - file may already be clean');
  process.exit(0);
}

content = content.substring(0, idx) + content.substring(idx + orphan.length);
writeFileSync(filePath, content);
console.log('SUCCESS - removed orphaned groups.map block');
