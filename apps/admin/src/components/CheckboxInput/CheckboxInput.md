### **Description:**

The checkbox input provides N number of checkboxes. This component takes a number of props from its parent.

<br/>

### **Props:**

| Name            | Type   | Required | Description                                                                   |
| --------------- | ------ | -------- | ----------------------------------------------------------------------------- |
| className       | string | no       | Apply's addition class names to the label                                     |
| controlChange   | func   | yes      | when an item is selected or deselected, that value is passed to this function |
| legend          | string | yes      | provides a label for the fieldset                                             |
| name            | string | yes      | name of the input                                                             |
| options         | array  | yes      | array of items that will be checkbox's                                        |
| required        | bool   | no       | Determines if input should be required. False by default                      |
| selectedOptions | array  | yes      | array of items that have been selected                                        |

<br/>

### **Example:**

```jsx
initialState = {
  items: ["apple", "pear", "grape", "kiwi"],
  selectedItems: []
};

const updateSelectedItems = item => {
  const { selectedItems } = state;
  if (selectedItems.includes(item)) {
    return setState({
      selectedItems: selectedItems.filter(i => {
        return i !== item;
      })
    });
  }

  return setState({ selectedItems: [...selectedItems, item] });
};

<CheckboxInput
  controlChange={updateSelectedItems}
  legend="fruit"
  name="fruit"
  options={state.items}
  selectedOptions={state.selectedItems}
/>;
```

---

<br/>
<br/>
