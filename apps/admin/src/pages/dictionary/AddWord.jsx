import React from "react";
import PageTemplate from "../../components/PageTemplate";
import WordForm from "../../forms/dictionary";

const AddWord = () => (
  <PageTemplate preventAlertClose={true} title="Add Word">
    <WordForm type="add" />
  </PageTemplate>
);

export default AddWord;
