### **Description:**

The data table component provides a table where the columns can be sorted and the rows can be selected, edited, configured, or deleted. This component takes a number of props from its parent.

<br/>

### **Props:**

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| addOns | array | yes | allows you to determine which functionality you would like to extend to the data table. The following options are available: 'select', 'config', 'edit', and/or delete' |
| caption | string | no | displays a caption for the table |
| controlRowSort | func | yes | returns the column to be sorted |
| headers | array | yes | array of all the columns for the table. Each is a key name for the objects in the row array, or an object `{ key, label, lang }`: `key` as above, `label` the visible column name (default: the key), `lang` a language code such as `'de'`, set as `lang` on that column's cells so screen readers pronounce German text correctly. The first column is the row's display column: its value names the row's controls |
| rows | array | yes | array of objects. Each object will make up a row in the table, referenced by that columns header. Give each row a unique `id`: rows are keyed by it, and it is the checkbox id (the mobile cards use `<id>-m`) |
| sortDirection | array | yes | the direction the column should be sorted. array can contain one of the following: 'ascending', 'descending', 'none' |
| sortedCol | string | yes | the column to be sorted |
| title | string | no | the title for the table |

<br/>

### Props (if config is selected):

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| configLabel | string | no | allows you to display a custom label for the config column. default is set to 'config' |
| controlConfigRow | func | yes | returns row to be configured |

<br/>

### Props (if delete is selected):
| Name | Type | Required | Description |
| --- | --- | --- | --- |
| controlDeleteRow | func | yes | returns row to be deleted |
| deleteLabel | string | no | allows you to display a custom label for the delete column. default is set to 'delete' |

<br/>

### Props (if edit is selected):
| Name | Type | Required | Description |
| --- | --- | --- | --- |
| controlEditRow | func | yes | returns row to be edited |
| editLabel | string | no | allows you to display a custom label for the edit column. default is set to 'edit' |

<br/>

### Props (if select is selected):
| Name | Type | Required | Description |
| --- | --- | --- | --- |
| controlRowSelection | func | yes | returns row that was selected |
| controlSelectAll | func | yes | is fired when the select all input is clicked |
| selectAllChecked | boolean | yes | determines if select all rows is checked or not |
| selectedRows | array | yes | array should contain the id's of all rows to be selected |

<br/>

### **Accessibility:**

- A native `table`: no `role="grid"`. Each `th` is named by its visible text (no `aria-label`), holds the sort `button`, and carries `aria-sort`.
- Every row control is named `<Verb> row: <item>`, e.g. "Edit row: Hund", "Delete row: Hund", "Select row: Hund". The verb is the control's own label (`previewLabel`, `configLabel`, `editLabel`, `deleteLabel`), so the visible label is always inside the name. The item is the row's first column.
- Both layouts (table, and cards at narrow widths) are in the DOM and CSS shows one, so every id is unique: the card copies end in `-m`.
- After a confirmed delete (once the parent's refetch gives new `rows`), focus moves to the next row's first control, else the previous row's, else the page `h1`. Parents need nothing beyond giving rows a stable `id`.

<br/>

### **Example:**

```jsx
import { sortDataTable } from "../../utils/dataTableUtils";

initialState = {
  headers: ['Band', 'Singer', 'Inception', 'Label'],
    rows: [
      {
        id: 1,
        Band: 'Napalm Death',
        Singer: 'Barney Greenway',
        Inception: '1981',
        Label: 'Century Media'
      },
      {
        id: 2,
        Band: 'Carcass',
        Singer: 'Jeff Walker',
        Inception: '1985',
        Label: 'Earache'
      },
      {
        id: 3,
        Band: 'Extreme Noise Terror',
        Singer: 'Dean Jones',
        Inception: '1985',
        Label: 'Candlelight'
      },
      {
        id: 4,
        Band: 'Discordance Axis',
        Singer: 'Jon Chang',
        Inception: '1992',
        Label: 'Hydrahead'
      }
    ],
    selectAll: false,
    selectedRows: [],
    sortedCol: null,
    sortDirection: "none",
};

const handleDeleteRow = index => {
  return console.log(index);
}

const handleRowSelection = id => {
  const { selectedRows } = state;
  
  return setState({
    selectedRows: selectedRows.includes(id)
      ? selectedRows.filter(item => item !== id)
      : [ ...selectedRows, id ]
  });
}

const handleSelectAll = () => {
  const { selectAll, rows } = state;

  return setState({ 
    selectAll: !selectAll,
    selectedRows: selectAll 
      ? []
      : rows.map(item => item.id)
  });
};

const handleSort = item => {
  const { sortedCol, sortDirection, rows} = state;
  const sortObj = sortDataTable(item, sortedCol, sortDirection, rows);

  return setState({
    rows: sortObj.sortedList,
    sortedCol: sortObj.sortedCol,
    sortDirection: sortObj.sortDirection
  });
};

<DataTable
  addOns={["select", "delete"]}
  caption="this is a caption"
  controlDeleteRow={handleDeleteRow}
  controlRowSelection={handleRowSelection}
  controlRowSort={handleSort}
  controlSelectAll={handleSelectAll}
  headers={state.headers} 
  rows={state.rows} 
  selectAllChecked={state.selectAll}
  selectedRows={state.selectedRows}
  sortDirection={state.sortDirection}
  sortedCol={state.sortedCol}
  title="Datatable Example"
/>
```

---

<br/>
<br/>