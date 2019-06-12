### **Description:**

The radio input provides N number of radio inputs. This component takes a number of props from its parent.

<br/>

### **Props:**

| Name            | Type   | Required | Description                                                                                                           |
| --------------- | ------ | -------- | --------------------------------------------------------------------------------------------------------------------- |
| altFieldset     | bool   | no       | if true, the default style for the fieldset will be removed                                                           |
| className       | string | no       | Apply's addition class names to the label                                                                             |
| controlChange   | func   | yes      | when an item is selected or deselected, that value is passed to this function                                         |
| legend          | string | yes      | provides a label for the fieldset                                                                                     |
| name            | string | yes      | name of the input                                                                                                     |
| options         | array  | yes      | array of items that will be radio inputs                                                                              |
| required        | bool   | no       | Determines if input should be required. False by default                                                              |
| selectedOptions | array  | yes      | array of items that have been selected                                                                                |
| style           | string | no       | select "btn" for button styled radio inputs. select "list" for list styled radio inputs. "btn" is selected by default |

<br/>

### **Example:**

```jsx
initialState = {
  items: ["apple", "pear", "grape", "kiwi"],
  selectedItem: []
};

const updateSelectedItem = item => {
  return setState({ selectedItem: [item] });
};

<RadioInput
  controlChange={updateSelectedItem}
  legend="fruit"
  name="fruit"
  options={state.items}
  selectedOptions={state.selectedItem}
/>;
```

---

<br/>
<br/>
