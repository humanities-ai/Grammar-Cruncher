### **Description:**

The single input component is your standard input element. It can be either a text input, number input, or a submit/button input. This component takes a number of props from its parent.

<br/>

### **Props:**
| Name | Type | Required | Description |
| --- | --- | --- | --- |
| className | string | no | Allows you to add additional class names if needed |
| content | string or number | no | the input value |
| controlChange | function | no | if input is a text or number input, the change event will be passed to this function |
| controlClick | function | no | if input is a button or submit, the click event will be passed to this function |
| customStyle | boolean | no | if true the normal styles for the input will be disabled |
| disabled | boolean | no | if true input will be disabled |
| inputType | string | yes | specifies which type of input to use. Can pick from one of the following options: 'text', 'number', 'submit', or 'button' |
| label | string | yes (if type 'text' or 'number') | label for input |
| lang | string | no | specifies the language for the input. Default is set to 'en' |
| maxLength | string | no | the max amount of characters the input should be able to hold |
| name | string | yes | the name of the input |
| placeholder | string | no | the placeholder text for the input |
| required | boolean | no | if true input will be required |

<br/>

### **Examples:**

```jsx
initialState = {
  content: ""
};

const handleInputChange = e => setState({ content: e.target.value });

<SingleInput
  content={state.content}
  controlChange={handleInputChange}
  inputType="text"
  label="Text Input:"
  name="text"
  placeholder="e.g. example"
/>;
```

---

```jsx
initialState = {
  content: ""
};

const handleInputChange = e => setState({ content: e.target.value });

<SingleInput
  content={state.content}
  controlChange={handleInputChange}
  inputType="number"
  label="Number Input:"
  name="number"
  required={true}
/>;
```

---

---

```jsx
const handleInputBTN = () => console.log('input btn clicked');

<SingleInput
  content="click me"
  controlClick={handleInputBTN}
  inputType="button"
  name="btn"
/>;
```

---

```jsx
const handleInputSubmit = () => console.log('submit');

<SingleInput
  content="submit"
  controlClick={handleInputSubmit}
  inputType="submit"
  name="submit"
/>;
```

---

<br/>
<br/>