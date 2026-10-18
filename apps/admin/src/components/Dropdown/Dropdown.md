### **Description:**

The drop-down component is your run of mill multi-select dropdown input. This component takes a number of props from its parent.

<br/>

### **Props:**

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| ariaLabel | string | no | provides an aria label for the select input |
| className | string | no | provides extra class names to the component if needed |
| controlSelectedOption | function | yes | returns the selected option |
| options | array | yes | array of options to select from |

<br/>

### **Example:**

```jsx
initialState = {
  items: ["apple", "pear", "grape", "kiwi"]
};

const handleSelectedItem = e => console.log(e.target.value);

<Dropdown 
  controlSelectedOption={handleSelectedItem}
  options={state.items}
/>
```

---

<br/>
<br/>