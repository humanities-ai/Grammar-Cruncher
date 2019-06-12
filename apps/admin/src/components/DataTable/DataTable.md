### **Description:**

The data table component provides a table where the columns can be sorted and the rows can be selected, edited, configured, or deleted. This component takes a number of props from its parent.

<br/>

### **Props:**

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| addOns | array | yes | allows you to determine which functionality you would like to extend to the data table. The following options are available: 'select', 'config', 'edit', and/or delete' |
| caption | string | no | displays a caption for the table |
| controlRowSort | func | yes | returns the column to be sorted |
| headers | array | yes | array of all the headers for the table (should be an array of key names for the objects in the row array) |
| rows | array | yes | array of objects. Each object will make up a row in the table, referenced by that columns header |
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