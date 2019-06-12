### **Description:**

The text area component provides a text area input. This component takes a number of props from its parent.

<br/>

### **Props:**
| Name | Type | Required | Description |
| --- | --- | --- | --- |
| className | string | no | allows for other styles to be applied if needed |
| cols | number | no | specifies how many columns should be displayed |
| content | string | yes | the input value |
| controlChange | function | yes | any changes in value within the textarea will be sent to this function |
| label | string | yes | the label for the text area |
| maxLength | string | no | specifies the max length for the text area |
| name | string | yes | the name of the text area |
| placeholder | string | no | the placeholder text for the text area | 
| resize | boolean | no | determines if the text area can be resized or not |
| rows | number | yes | specifies how many rows the text area will have |
| required | boolean | no | if true the text area will be required |

### **Example:**

```jsx
initialState = {
  content: ""
};

const handleContent = e => setState({ content: e.target.value });

<Textarea 
  content={state.content}
  controlChange={handleContent}
  label="Text area:"
  name="textarea"
  rows={5}
/>;
```

---

<br/>
<br/>